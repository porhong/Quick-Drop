import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";
import { fromBase64Url, randomBytes, sha256, toBase64Url, toHex, type Bytes } from "../crypto/bytes";
import { decryptHeader } from "../crypto/file";
import {
  decapsulate,
  deriveKeys,
  generateKeyPair,
  verifyConfirmTag,
} from "../crypto/pairing";
import { decryptInWorker, stopCryptoWorker } from "../crypto/worker-client";
import * as api from "../lib/api";
import { AppError, errorCode, type AppErrorCode } from "../lib/errors";
import { safeFileName } from "../lib/file-kind";
import { buildJoinUrl } from "../lib/join-link";
import { HEARTBEAT_MS, MAX_PHONES, POLL_MS } from "../lib/limits";
import { singleFlight } from "../lib/single-flight";

export interface ReceivedFile {
  id: string;
  name: string;
  size: number;
}

/** Secrets for the open session. Kept out of the store's state on purpose. */
interface Secrets {
  publicKey: Bytes;
  secretKey: Bytes;
  /** QR secret by join token ID. */
  qrSecrets: Map<string, Bytes>;
  /** Header key by member ID. */
  headerKeys: Map<string, CryptoKey>;
  fileKeys: Map<string, { key: Bytes; path: string; size: number }>;
  /** Members and files that failed a check. They are not tried again. */
  rejected: Set<string>;
  opened: Map<string, Promise<Blob>>;
}

export const usePcStore = defineStore("pc", () => {
  const phase = ref<"ready" | "starting" | "open" | "ended">("ready");
  const error = ref<AppErrorCode | null>(null);
  const sessionId = ref<string | null>(null);
  const expiresAt = ref(0);
  const qr = shallowRef<{ url: string; tokenId: string; expiresAt: number } | null>(null);
  const phones = ref(0);
  const files = ref<ReceivedFile[]>([]);
  const connected = ref(true);
  const blockedPhone = ref(false);
  const damagedFiles = ref(0);

  const hasPhones = computed(() => phones.value > 0);

  let secrets: Secrets | null = null;
  /** Server clock minus this PC's clock, so countdowns are right on a wrong clock. */
  let clockOffset = 0;
  let stops: Array<() => void> = [];

  const toLocalTime = (iso: string) => Date.parse(iso) - clockOffset;

  /** The end only ever moves later, so an older reply that arrives late cannot undo it. */
  const setEnd = (iso: string) => {
    expiresAt.value = Math.max(expiresAt.value, toLocalTime(iso));
  };

  async function start() {
    if (phase.value === "starting" || phase.value === "open") return;
    phase.value = "starting";
    error.value = null;
    try {
      await api.ensureSignedIn();
      const pair = generateKeyPair();
      const session = await api.startSession(toBase64Url(pair.publicKey));
      secrets = {
        ...pair,
        qrSecrets: new Map(),
        headerKeys: new Map(),
        fileKeys: new Map(),
        rejected: new Set(),
        opened: new Map(),
      };
      clockOffset = Date.parse(session.server_now) - Date.now();
      sessionId.value = session.session_id;
      expiresAt.value = toLocalTime(session.expires_at);
      files.value = [];
      phones.value = 0;
      blockedPhone.value = false;
      damagedFiles.value = 0;
      connected.value = true;
      await refreshQr();
      if (!secrets) return;
      phase.value = "open";
      keepAlive(session.session_id);
    } catch (cause) {
      wipe();
      error.value = errorCode(cause);
      phase.value = "ready";
    }
  }

  function keepAlive(id: string) {
    const every = (ms: number, run: () => void) => {
      const timer = setInterval(run, ms);
      stops.push(() => clearInterval(timer));
    };
    every(HEARTBEAT_MS, () => void api.touchSession(id).catch(() => {}));
    every(POLL_MS, () => void sync());
    every(1000, () => {
      if (Date.now() >= expiresAt.value) finish();
      else if (qr.value && Date.now() >= qr.value.expiresAt) void refreshQr().catch(() => {});
    });
    stops.push(api.listenForChanges(id, () => void sync()));

    // Holding a lock stops the browser from freezing this tab while the presenter
    // works in another window, which would end the session.
    const release = new AbortController();
    void navigator.locks
      ?.request(`quick-drop-${id}`, { signal: release.signal }, () => new Promise<void>((resolve) => {
        release.signal.addEventListener("abort", () => resolve());
      }))
      .catch(() => {});
    stops.push(() => release.abort());
  }

  const refreshQr = singleFlight(async () => {
    const current = secrets;
    const id = sessionId.value;
    if (!current || !id) return;
    const token = randomBytes(32);
    const secret = randomBytes(32);
    try {
      const row = await api.createJoinToken(id, toHex(await sha256(token)));
      if (current !== secrets) return;
      current.qrSecrets.set(row.token_id, secret);
      qr.value = {
        url: buildJoinUrl(location.origin, {
          token,
          secret,
          fingerprint: await sha256(current.publicKey),
        }),
        tokenId: row.token_id,
        expiresAt: toLocalTime(row.expires_at),
      };
    } catch (cause) {
      if (errorCode(cause) === "session_closed") finish();
      else throw cause;
    }
  });

  /** Reads the tables again and acts on whatever is new. */
  const sync = singleFlight(async () => {
    const current = secrets;
    const id = sessionId.value;
    if (!current || !id) return;
    try {
      const [end, members, rows] = await Promise.all([
        api.sessionEnd(id),
        api.listMembers(id),
        api.listReadyFiles(id),
      ]);
      if (current !== secrets) return;
      connected.value = true;
      if (!end) return finish();
      setEnd(end);

      for (const member of members) await acceptMember(current, member);
      if (current !== secrets) return;
      const accepted = members.filter((member) => current.headerKeys.has(member.id));
      phones.value = new Set(accepted.map((member) => member.user_id)).size;

      const joined = new Set(members.map((member) => member.user_id)).size;
      if (joined >= MAX_PHONES) qr.value = null;
      else if (!qr.value || members.some((member) => member.join_token_id === qr.value?.tokenId)) {
        await refreshQr();
      }

      for (const row of rows) await acceptFile(current, row);

      const ready = new Set(rows.map((row) => row.id));
      const gone = files.value.filter((file) => !ready.has(file.id));
      // A session that closed during these reads looks empty too, so make sure it is open.
      if (gone.length && (await api.sessionEnd(id)) && current === secrets) {
        for (const file of gone) dropFile(current, file.id);
      }
    } catch {
      if (current === secrets) connected.value = false;
    }
  });

  async function acceptMember(current: Secrets, member: api.MemberRow) {
    if (current.headerKeys.has(member.id) || current.rejected.has(member.id)) return;
    if (!member.kem_ciphertext || !member.confirm_tag) return;

    const qrSecret = current.qrSecrets.get(member.join_token_id);
    let headerKey: CryptoKey | null = null;
    if (qrSecret) {
      try {
        const ciphertext = fromBase64Url(member.kem_ciphertext);
        const keys = await deriveKeys(decapsulate(ciphertext, current.secretKey), {
          sessionId: member.session_id,
          memberId: member.id,
          publicKey: current.publicKey,
          ciphertext,
          qrSecret,
        });
        if (await verifyConfirmTag(keys, fromBase64Url(member.confirm_tag))) {
          headerKey = keys.headerKey;
        }
      } catch {
        // Malformed input counts as a failed check.
      }
    }
    if (!headerKey) {
      current.rejected.add(member.id);
      blockedPhone.value = true;
      return;
    }
    if (!member.confirmed_at) {
      try {
        await api.confirmMember(member.id);
      } catch (cause) {
        // Already confirmed by a call whose reply was lost: carry on.
        if (errorCode(cause) !== "handshake_rejected") throw cause;
      }
    }
    current.headerKeys.set(member.id, headerKey);
  }

  async function acceptFile(current: Secrets, row: api.FileRow) {
    if (current.fileKeys.has(row.id) || current.rejected.has(row.id)) return;
    const headerKey = current.headerKeys.get(row.member_id);
    if (!headerKey) return;
    try {
      const header = await decryptHeader(row.header, headerKey, {
        sessionId: row.session_id,
        memberId: row.member_id,
        fileId: row.id,
      });
      if (current !== secrets) return;
      current.fileKeys.set(row.id, { key: header.key, path: row.storage_path, size: header.size });
      files.value.push({ id: row.id, name: safeFileName(header.name), size: header.size });
    } catch {
      current.rejected.add(row.id);
      damagedFiles.value++;
    }
  }

  /** Forgets a file that the phone deleted, with its key and its decrypted copy. */
  function dropFile(current: Secrets, id: string) {
    current.fileKeys.get(id)?.key.fill(0);
    current.fileKeys.delete(id);
    current.opened.delete(id);
    files.value = files.value.filter((file) => file.id !== id);
  }

  /** Downloads and decrypts a file once, then keeps it in memory for the session. */
  function openFile(id: string): Promise<Blob> {
    const current = secrets;
    const file = current?.fileKeys.get(id);
    if (!current || !file) return Promise.reject(new AppError("session_closed"));
    let opened = current.opened.get(id);
    if (!opened) {
      opened = (async () => {
        const sealed = await api.downloadCiphertext(file.path);
        try {
          return await decryptInWorker(sealed, file.key, file.size);
        } catch {
          throw new AppError("security");
        }
      })();
      current.opened.set(id, opened);
      opened.catch(() => current.opened.delete(id));
    }
    return opened;
  }

  async function extend(minutes: number) {
    const id = sessionId.value;
    if (!id) throw new AppError("session_closed");
    const { expires_at } = await api.extendSession(id, minutes);
    if (id === sessionId.value) setEnd(expires_at);
  }

  async function end() {
    const id = sessionId.value;
    if (!id) return;
    try {
      await api.endSession(id);
    } catch (cause) {
      error.value = errorCode(cause);
      return;
    }
    finish();
  }

  function finish() {
    if (phase.value === "ready" || phase.value === "ended") return;
    wipe();
    phase.value = "ended";
  }

  function wipe() {
    for (const stop of stops) stop();
    stops = [];
    secrets?.secretKey.fill(0);
    secrets?.qrSecrets.forEach((secret) => secret.fill(0));
    secrets?.fileKeys.forEach((file) => file.key.fill(0));
    secrets = null;
    stopCryptoWorker();
    sessionId.value = null;
    qr.value = null;
    files.value = [];
    phones.value = 0;
    error.value = null;
  }

  return {
    phase, error, expiresAt, qr, phones, hasPhones, files, connected, blockedPhone, damagedFiles,
    start, extend, end, openFile,
  };
});
