import { Upload } from "tus-js-client";
import { supabase } from "../utils/supabase";
import { BUCKET } from "./api";

/** Hosted projects upload through the direct storage host; local ones do not have it. */
export function resumableEndpoint(projectUrl: string): string {
  const url = new URL(projectUrl);
  url.hostname = url.hostname.replace(/^([a-z0-9]+)\.supabase\.co$/, "$1.storage.supabase.co");
  return `${url.origin}/storage/v1/upload/resumable`;
}

export interface UploadHandlers {
  onProgress(sent: number, total: number): void;
  onSuccess(): void;
  onError(): void;
}

/**
 * Calling `start()` again after an error continues from the last stored byte.
 * Nothing is kept for resuming after a reload: the keys would be gone anyway.
 */
export function createUpload(blob: Blob, path: string, handlers: UploadHandlers): Upload {
  return new Upload(blob, {
    endpoint: resumableEndpoint(import.meta.env.VITE_SUPABASE_URL),
    chunkSize: 6 * 1024 * 1024, // Supabase requires exactly 6 MB.
    retryDelays: [0, 2000, 5000, 10_000, 20_000],
    uploadDataDuringCreation: true,
    storeFingerprintForResuming: false,
    headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, "x-upsert": "false" },
    metadata: {
      bucketName: BUCKET,
      objectName: path,
      contentType: "application/octet-stream",
      cacheControl: "0",
    },
    async onBeforeRequest(request) {
      // getSession refreshes the token when it is about to expire.
      const { data } = await supabase.auth.getSession();
      if (data.session) request.setHeader("Authorization", `Bearer ${data.session.access_token}`);
    },
    onProgress: handlers.onProgress,
    onSuccess: () => handlers.onSuccess(),
    onError: () => handlers.onError(),
  });
}
