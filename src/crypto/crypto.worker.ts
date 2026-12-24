import type { Bytes } from "./bytes";
import { decryptContent, encryptContent } from "./file";

export type WorkerJob =
  | { id: number; kind: "encrypt"; blob: Blob; key: Bytes }
  | { id: number; kind: "decrypt"; blob: Blob; key: Bytes; size: number };

export type WorkerReply = { id: number; blob: Blob } | { id: number; error: string };

self.onmessage = async ({ data: job }: MessageEvent<WorkerJob>) => {
  let reply: WorkerReply;
  try {
    const blob =
      job.kind === "encrypt"
        ? await encryptContent(job.blob, job.key)
        : await decryptContent(job.blob, job.key, job.size);
    reply = { id: job.id, blob };
  } catch (error) {
    reply = { id: job.id, error: error instanceof Error ? error.name : "Error" };
  }
  self.postMessage(reply);
};
