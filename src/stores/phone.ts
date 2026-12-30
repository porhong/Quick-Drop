import type { Upload } from "tus-js-client";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { fromBase64Url, randomBytes, sameBytes, sha256, toBase64Url } from "../crypto/bytes";
import { encryptHeader, encryptedSize } from "../crypto/file";
import { createConfirmTag, deriveKeys, encapsulate } from "../crypto/pairing";
import { encryptInWorker, stopCryptoWorker } from "../crypto/worker-client";
import * as api from "../lib/api";
import { AppError, errorCode, type AppErrorCode } from "../lib/errors";
import type { JoinLink } from "../lib/join-link";
import { MAX_FILE_BYTES, POLL_MS } from "../lib/limits";
import { singleFlight } from "../lib/single-flight";
import { createUpload } from "../lib/upload";

export type SendStatus = "queued" | "encrypting" | "uploading" | "done" | "failed";

export interface OutgoingFile {
  id: string;
  name: string;
  size: number;
  status: SendStatus;
  /** 0 to 100 */
  progress: number;
  /** The phone is deleting this sent file from the session. */
  deleting?: "working" | "failed";
  error: AppErrorCode | "too_large" | "unreadable" | null;
}

/** What a retry needs in order to continue instead of starting again. */
interface Job {
  file: File;
  sealed?: Blob;
  header?: string;
  path?: string;
  upload?: Upload;
  uploaded?: boolean;
  /** Settles the running upload when the user cancels it. */
  abort?: () => void;
}

const CONFIRM_TIMEOUT_MS = 45_000;

export const usePhoneStore = defineStore("phone", () => {
  const phase = ref<"joining" | "ready" | "ended" | "error">("joining");
  const error = ref<AppErrorCode | null>(null);
  const expiresAt = ref(0);
  const outgoing = ref<OutgoingFile[]>([]);

  const sending = computed(() =>
    outgoing.value.some((file) => ["queued", "encrypting", "uploading"].includes(file.status)),
  );

  // Never exposed as state.
  let session: { id: string; memberId: string; headerKey: CryptoKey } | null = null;
  const jobs = new Map<string, Job>();
  let stops: Array<() => void> = [];
  let attempt = 0;
  /** Server clock minus this phone's clock. */
  let clockOffset = 0;
  let working = false;

  async function join(link: JoinLink | null) {
    reset();
    const current = ++attempt;
    phase.value = "joining";
    if (!link) return fail("qr_expired");
    try {
      await api.ensureSignedIn();
      const joined = await api.joinSession(link.token);
      if (current !== attempt) return;

      const publicKey = fromBase64Url(joined.public_key);
      if (!sameBytes(await sha256(publicKey), link.fingerprint)) throw new AppError("security");

      const { ciphertext, sharedSecret } = encapsulate(publicKey);
      const keys = await deriveKeys(sharedSecret, {
        sessionId: joined.session_id,
        memberId: joined.member_id,
        publicKey,
        ciphertext,
        qrSecret: link.secret,
      });
      sharedSecret.fill(0);
      link.secret.fill(0);
      await api.submitHandshake(
        joined.member_id,
        toBase64Url(ciphertext),
        toBase64Url(await createConfirmTag(keys)),
      );
      if (current !== attempt) return;

      session = { id: joined.session_id, memberId: joined.member_id, headerKey: keys.headerKey };
      clockOffset = Date.parse(joined.server_now) - Date.now();
      expiresAt.value = Date.parse(joined.expires_at) - clockOffset;
      watchSession(joined.session_id);
    } catch (cause) {
      if (current === attempt) fail(errorCode(cause));
    }
  }

  function watchSession(id: string) {
    const startedAt = Date.now();
    let lastSync = 0;
    const timer = setInterval(() => {
      if (Date.now() >= expiresAt.value) return finish();
      if (phase.value === "joining" && Date.now() - startedAt > CONFIRM_TIMEOUT_MS) {
        return fail("network");
      }
      if (Date.now() - lastSync >= (phase.value === "joining" ? 2000 : POLL_MS)) {
        lastSync = Date.now();
        void sync();
      }
    }, 1000);
    const resume = () => {
      if (document.visibilityState !== "visible") return;
      void sync();
      retryNetworkFailures();
    };
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    stops.push(
      () => clearInterval(timer),
      () => window.removeEventListener("online", resume),
      () => document.removeEventListener("visibilitychange", resume),
      api.listenForChanges(id, () => void sync()),
    );
  }

  const sync = singleFlight(async () => {
    const current = session;
    if (!current) return;
    try {
      const end = await api.sessionEnd(current.id);
      if (current !== session) return;
      if (!end) return finish();
      // The PC can extend the session. The end only ever moves later.
      expiresAt.value = Math.max(expiresAt.value, Date.parse(end) - clockOffset);
      if (phase.value === "joining") {
        const members = await api.listMembers(current.id);
        if (current !== session) return;
        const me = members.find((member) => member.id === current.memberId);
        if (me?.confirmed_at) phase.value = "ready";
      }
    } catch {
      // Offline or a brief server error. The next poll tries again.
    }
  });

  function addFiles(list: Iterable<File>) {
    for (const file of list) {
      const id = crypto.randomUUID();
      const tooLarge = file.size > MAX_FILE_BYTES;
      outgoing.value.push({
        id,
        name: file.name,
        size: file.size,
        status: tooLarge ? "failed" : "queued",
        progress: 0,
        error: tooLarge ? "too_large" : null,
      });
      if (!tooLarge) jobs.set(id, { file });
    }
    void work();
  }

  /** Sends one file at a time, so a phone holds at most one encrypted copy. */
  async function work() {
    if (working) return;
    working = true;
    const lock = await navigator.wakeLock?.request("screen").catch(() => undefined);
    try {
      let next: OutgoingFile | undefined;
      while ((next = outgoing.value.find((file) => file.status === "queued"))) await send(next);
    } finally {
      working = false;
      void lock?.release().catch(() => {});
    }
  }

  async function send(file: OutgoingFile) {
    const job = jobs.get(file.id);
    const current = session;
    if (!job || !current) {
      file.status = "failed";
      return;
    }
    const cancelled = () => !jobs.has(file.id);
    file.error = null;
    try {
      if (!job.sealed) {
        file.status = "encrypting";
        const key = randomBytes(32);
        try {
          job.sealed = await encryptInWorker(job.file, key);
        } catch {
          file.status = "failed";
          file.error = "unreadable";
          return;
        }
        job.header = await encryptHeader(
          { name: job.file.name, type: job.file.type, size: job.file.size, key },
          current.headerKey,
          { sessionId: current.id, memberId: current.memberId, fileId: file.id },
        );
        key.fill(0);
      }
      if (cancelled()) return;
      file.status = "uploading";
      job.path ??= await api.addFile(
        current.memberId, file.id, encryptedSize(job.file.size), job.header!,
      );
      if (cancelled()) return void api.cancelFile(file.id).catch(() => {});

      if (!job.uploaded) await upload(file, job);
      if (cancelled()) return;
      await api.completeFile(file.id);
      file.progress = 100;
      file.status = "done";
      jobs.delete(file.id);
    } catch (cause) {
      if (cancelled()) return;
      file.status = "failed";
      file.error = errorCode(cause);
      void sync();
    }
  }

  function upload(file: OutgoingFile, job: Job): Promise<void> {
    return new Promise((resolve, reject) => {
      job.abort = resolve;
      const handlers = {
        onProgress: (sent: number, total: number) => {
          file.progress = Math.min(99, Math.floor((sent / total) * 100));
        },
        onSuccess: () => {
          job.uploaded = true;
          resolve();
        },
        onError: () => {
          // The last reply may have been lost after the file arrived in full.
          api.completeFile(file.id).then(handlers.onSuccess, () => reject(new AppError("network")));
        },
      };
      job.upload ??= createUpload(job.sealed!, job.path!, handlers);
      Object.assign(job.upload.options, handlers);
      job.upload.start();
    });
  }

  function retry(id: string) {
    const file = outgoing.value.find((item) => item.id === id);
    if (file?.status !== "failed" || !jobs.has(id)) return;
    file.status = "queued";
    file.error = null;
    void work();
  }

  function retryNetworkFailures() {
    for (const file of outgoing.value) if (file.error === "network") retry(file.id);
  }

  /** Stops a file that is still being sent, or clears it from the list. */
  function remove(id: string) {
    const job = jobs.get(id);
    jobs.delete(id);
    outgoing.value = outgoing.value.filter((file) => file.id !== id);
    if (!job) return;
    void (async () => {
      await job.upload?.abort(true).catch(() => {});
      job.abort?.();
      if (job.path) await api.cancelFile(id).catch(() => {});
    })();
  }

  /** Deletes a sent file from the session, so the PC stops showing it. */
  async function deleteSent(id: string) {
    const current = session;
    const file = outgoing.value.find((item) => item.id === id);
    if (!current || file?.status !== "done" || file.deleting === "working") return;
    file.deleting = "working";
    try {
      await api.deleteFile(id);
      if (current === session) outgoing.value = outgoing.value.filter((item) => item.id !== id);
    } catch {
      file.deleting = "failed";
      void sync();
    }
  }

  function fail(code: AppErrorCode) {
    reset();
    error.value = code;
    phase.value = code === "session_closed" ? "ended" : "error";
  }

  function finish() {
    reset();
    phase.value = "ended";
  }

  function reset() {
    attempt++;
    for (const stop of stops) stop();
    stops = [];
    for (const job of jobs.values()) {
      void job.upload?.abort().catch(() => {});
      job.abort?.();
    }
    jobs.clear();
    stopCryptoWorker();
    session = null;
    outgoing.value = [];
    error.value = null;
  }

  return { phase, error, expiresAt, outgoing, sending, join, addFiles, retry, remove, deleteSent };
});
