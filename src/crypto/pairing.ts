/**
 * Key agreement between the phone and the PC.
 *
 * X-Wing (ML-KEM-768 + X25519) gives a shared secret. The QR secret, which the
 * server never sees, is mixed in, and HKDF binds the result to this session,
 * member, public key and ciphertext.
 */
import { ml_kem768_x25519 as xwing } from "@noble/post-quantum/hybrid.js";
import { concat, sha256, utf8, uuidBytes, type Bytes } from "./bytes";

const VERSION = "quick-drop/v1";

export interface PairingContext {
  sessionId: string;
  memberId: string;
  publicKey: Bytes;
  ciphertext: Bytes;
  /** The 32-byte `s` value from the QR code. */
  qrSecret: Bytes;
}

export interface SessionKeys {
  /** AES-256-GCM, for file headers. */
  headerKey: CryptoKey;
  /** HMAC-SHA-256, for the confirmation tag. */
  confirmKey: CryptoKey;
}

export function generateKeyPair(): { publicKey: Bytes; secretKey: Bytes } {
  const pair = xwing.keygen();
  return { publicKey: new Uint8Array(pair.publicKey), secretKey: new Uint8Array(pair.secretKey) };
}

export function encapsulate(publicKey: Bytes): { ciphertext: Bytes; sharedSecret: Bytes } {
  const { cipherText, sharedSecret } = xwing.encapsulate(publicKey);
  return { ciphertext: new Uint8Array(cipherText), sharedSecret: new Uint8Array(sharedSecret) };
}

export function decapsulate(ciphertext: Bytes, secretKey: Bytes): Bytes {
  return new Uint8Array(xwing.decapsulate(ciphertext, secretKey));
}

export async function deriveKeys(sharedSecret: Bytes, context: PairingContext): Promise<SessionKeys> {
  if (sharedSecret.length !== 32 || context.qrSecret.length !== 32) {
    throw new Error("invalid key material");
  }
  const salt = await sha256(
    concat(
      utf8(VERSION),
      uuidBytes(context.sessionId),
      uuidBytes(context.memberId),
      context.publicKey,
      context.ciphertext,
    ),
  );
  const input = concat(sharedSecret, context.qrSecret);
  const master = await crypto.subtle.importKey("raw", input, "HKDF", false, ["deriveKey"]);
  input.fill(0);
  const hkdf = (info: string) => ({
    name: "HKDF",
    hash: "SHA-256",
    salt,
    info: utf8(`${VERSION} ${info}`),
  });
  const [headerKey, confirmKey] = await Promise.all([
    crypto.subtle.deriveKey(hkdf("header"), master, { name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]),
    crypto.subtle.deriveKey(
      hkdf("confirm"),
      master,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign", "verify"],
    ),
  ]);
  return { headerKey, confirmKey };
}

const CONFIRM_MESSAGE = utf8(`${VERSION} phone confirms`);

export async function createConfirmTag(keys: SessionKeys): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.sign("HMAC", keys.confirmKey, CONFIRM_MESSAGE));
}

export function verifyConfirmTag(keys: SessionKeys, tag: Bytes): Promise<boolean> {
  return crypto.subtle.verify("HMAC", keys.confirmKey, tag, CONFIRM_MESSAGE);
}
