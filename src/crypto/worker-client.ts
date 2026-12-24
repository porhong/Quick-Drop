import type { Bytes } from "./bytes";
import type { WorkerJob, WorkerReply } from "./crypto.worker";

type NewJob = WorkerJob extends infer Job ? (Job extends WorkerJob ? Omit<Job, "id"> : never) : never;

let worker: Worker | undefined;
let nextId = 0;
const waiting = new Map<number, { resolve: (blob: Blob) => void; reject: (error: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./crypto.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if ("blob" in data) job?.resolve(data.blob);
    else job?.reject(new Error(data.error));
  };
  worker.onerror = () => stopCryptoWorker();
  return worker;
}

function run(job: NewJob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    getWorker().postMessage({ ...job, id });
  });
}

export const encryptInWorker = (blob: Blob, key: Bytes) => run({ kind: "encrypt", blob, key });
export const decryptInWorker = (blob: Blob, key: Bytes, size: number) =>
  run({ kind: "decrypt", blob, key, size });

/** Ends the worker and everything it holds in memory. */
export function stopCryptoWorker(): void {
  worker?.terminate();
  worker = undefined;
  for (const job of waiting.values()) job.reject(new Error("stopped"));
  waiting.clear();
}
