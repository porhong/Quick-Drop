/**
 * File encryption. Each file has its own random AES-256-GCM key and is split
 * into 4 MiB chunks. The nonce is the chunk number plus a "last chunk" flag, so
 * a reordered, missing, repeated or changed chunk fails to decrypt. The nonce
 * never repeats because a file key encrypts exactly one file.
 */
import { concat, fromBase64Url, randomBytes, toBase64Url, utf8, uuidBytes, type Bytes } from "./bytes";

export const CHUNK_BYTES = 4 * 1024 * 1024;
export const TAG_BYTES = 16;
const NONCE_BYTES = 12;
/** Header text is padded to a multiple of this, which hides the name's length. */
const HEADER_BLOCK = 256;
const MAX_NAME_LENGTH = 200;

export interface FileIds {
  sessionId: string;
  memberId: string;
  fileId: string;
}

export interface FileHeader {
  name: string;
  /** Claimed by the phone. Never use it to decide how to display the file. */
  type: string;
  size: number;
  key: Bytes;
}

export function encryptedSize(size: number): number {
  return size + TAG_BYTES * Math.max(1, Math.ceil(size / CHUNK_BYTES));
}

function chunkNonce(index: number, last: boolean): Bytes {
  const nonce = new Uint8Array(NONCE_BYTES);
  new DataView(nonce.buffer).setUint32(7, index);
  nonce[11] = last ? 1 : 0;
  return nonce;
}

function headerBinding({ sessionId, memberId, fileId }: FileIds): Bytes {
  return concat(
    utf8("quick-drop/v1 file header"),
    uuidBytes(sessionId),
    uuidBytes(memberId),
    uuidBytes(fileId),
  );
}

/** Shortens a long name but keeps its extension. */
function clampName(name: string): string {
  const chars = Array.from(name);
  if (chars.length <= MAX_NAME_LENGTH) return name;
  const extension = Array.from(/\.[^.]{1,10}$/.exec(name)?.[0] ?? "");
  return [...chars.slice(0, MAX_NAME_LENGTH - extension.length), ...extension].join("");
}

export async function encryptHeader(
  header: FileHeader,
  headerKey: CryptoKey,
  ids: FileIds,
): Promise<string> {
  const json = utf8(
    JSON.stringify({
      name: clampName(header.name),
      type: header.type.slice(0, 100),
      size: header.size,
      key: toBase64Url(header.key),
    }),
  );
  // JSON.parse ignores trailing spaces, so spaces work as padding.
  const padded = new Uint8Array(Math.ceil(json.length / HEADER_BLOCK) * HEADER_BLOCK).fill(0x20);
  padded.set(json);
  const iv = randomBytes(NONCE_BYTES);
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: headerBinding(ids) },
    headerKey,
    padded,
  );
  return toBase64Url(concat(iv, new Uint8Array(sealed)));
}

export async function decryptHeader(
  sealed: string,
  headerKey: CryptoKey,
  ids: FileIds,
): Promise<FileHeader> {
  const bytes = fromBase64Url(sealed);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.slice(0, NONCE_BYTES), additionalData: headerBinding(ids) },
    headerKey,
    bytes.slice(NONCE_BYTES),
  );
  const value = JSON.parse(new TextDecoder().decode(plain)) as Record<string, unknown>;
  const key = typeof value.key === "string" ? fromBase64Url(value.key) : new Uint8Array();
  if (
    typeof value.name !== "string" ||
    typeof value.type !== "string" ||
    !Number.isSafeInteger(value.size) ||
    (value.size as number) < 0 ||
    key.length !== 32
  ) {
    throw new Error("invalid file header");
  }
  return { name: value.name, type: value.type, size: value.size as number, key };
}

function importFileKey(key: Bytes, usage: "encrypt" | "decrypt"): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", key, "AES-GCM", false, [usage]);
}

export async function encryptContent(file: Blob, key: Bytes): Promise<Blob> {
  const cryptoKey = await importFileKey(key, "encrypt");
  const chunks = Math.max(1, Math.ceil(file.size / CHUNK_BYTES));
  const parts: ArrayBuffer[] = [];
  for (let index = 0; index < chunks; index++) {
    const plain = await file.slice(index * CHUNK_BYTES, (index + 1) * CHUNK_BYTES).arrayBuffer();
    const iv = chunkNonce(index, index === chunks - 1);
    parts.push(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, plain));
  }
  return new Blob(parts, { type: "application/octet-stream" });
}

export async function decryptContent(sealed: Blob, key: Bytes, size: number): Promise<Blob> {
  if (sealed.size !== encryptedSize(size)) throw new Error("file is incomplete");
  const cryptoKey = await importFileKey(key, "decrypt");
  const step = CHUNK_BYTES + TAG_BYTES;
  const chunks = Math.ceil(sealed.size / step);
  const parts: ArrayBuffer[] = [];
  for (let index = 0; index < chunks; index++) {
    const chunk = await sealed.slice(index * step, (index + 1) * step).arrayBuffer();
    const iv = chunkNonce(index, index === chunks - 1);
    parts.push(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, cryptoKey, chunk));
  }
  return new Blob(parts, { type: "application/octet-stream" });
}
