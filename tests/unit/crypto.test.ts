import { describe, expect, it } from "vitest";
import { randomBytes, sameBytes, sha256, uuidBytes, type Bytes } from "../../src/crypto/bytes";
import {
  CHUNK_BYTES, decryptContent, decryptHeader, encryptContent, encryptedSize, encryptHeader, TAG_BYTES,
} from "../../src/crypto/file";
import {
  createConfirmTag, decapsulate, deriveKeys, encapsulate, generateKeyPair, verifyConfirmTag,
} from "../../src/crypto/pairing";

const ids = () => ({
  sessionId: crypto.randomUUID(),
  memberId: crypto.randomUUID(),
  fileId: crypto.randomUUID(),
});

async function pair(change: { secret?: Bytes; publicKey?: Bytes; memberId?: string } = {}) {
  const pc = generateKeyPair();
  const { sessionId, memberId } = ids();
  const qrSecret = randomBytes(32);
  const { ciphertext, sharedSecret } = encapsulate(change.publicKey ?? pc.publicKey);
  const phone = await deriveKeys(sharedSecret, {
    sessionId, memberId, publicKey: change.publicKey ?? pc.publicKey, ciphertext,
    qrSecret: change.secret ?? qrSecret,
  });
  const pcKeys = await deriveKeys(decapsulate(ciphertext, pc.secretKey), {
    sessionId, memberId: change.memberId ?? memberId, publicKey: pc.publicKey, ciphertext, qrSecret,
  });
  return verifyConfirmTag(pcKeys, await createConfirmTag(phone));
}

describe("pairing", () => {
  it("has the X-Wing sizes the database expects", () => {
    const { publicKey } = generateKeyPair();
    expect(publicKey.length).toBe(1216);
    expect(encapsulate(publicKey).ciphertext.length).toBe(1120);
  });
  it("confirms a phone that scanned the code", async () => expect(await pair()).toBe(true));
  it("rejects a wrong QR secret", async () =>
    expect(await pair({ secret: randomBytes(32) })).toBe(false));
  it("rejects a swapped public key", async () =>
    expect(await pair({ publicKey: generateKeyPair().publicKey })).toBe(false));
  it("binds the keys to the member", async () =>
    expect(await pair({ memberId: crypto.randomUUID() })).toBe(false));
});

describe("file content", () => {
  const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
  const big = (size: number) => {
    const bytes = new Uint8Array(size);
    for (let i = 0; i < size; i += 65536) bytes.set(randomBytes(Math.min(65536, size - i)), i);
    return bytes;
  };

  it.each([0, 1, CHUNK_BYTES - 1, CHUNK_BYTES, CHUNK_BYTES + 1, 45 * 1024 * 1024])(
    "round-trips %i bytes with the same SHA-256",
    async (size) => {
      const key = randomBytes(32);
      const plain = big(size);
      const sealed = await encryptContent(new Blob([plain]), key);
      expect(sealed.size).toBe(encryptedSize(size));
      expect(sealed.size).toBeLessThanOrEqual(47_200_000);
      const out = await bytesOf(await decryptContent(sealed, key, size));
      expect(sameBytes(await sha256(out), await sha256(plain))).toBe(true);
    },
  );

  it("rejects changed, reordered, repeated and cut chunks", async () => {
    const key = randomBytes(32);
    const size = CHUNK_BYTES * 3;
    const sealed = await encryptContent(new Blob([big(size)]), key);
    const step = CHUNK_BYTES + TAG_BYTES;
    const [a, b, c] = [0, 1, 2].map((i) => sealed.slice(i * step, (i + 1) * step));
    const changed = await bytesOf(sealed);
    changed[step + 5]! ^= 1;
    await expect(decryptContent(new Blob([changed]), key, size)).rejects.toThrow();
    await expect(decryptContent(new Blob([b!, a!, c!]), key, size)).rejects.toThrow();
    await expect(decryptContent(new Blob([a!, a!, c!]), key, size)).rejects.toThrow();
    await expect(decryptContent(new Blob([a!, b!]), key, size)).rejects.toThrow();
    // Even if the size were changed to match, the "last chunk" flag is missing.
    await expect(decryptContent(new Blob([a!, b!]), key, CHUNK_BYTES * 2)).rejects.toThrow();
  });
});

describe("file header", () => {
  const headerKey = () =>
    crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const header = (name: string) => ({ name, type: "application/pdf", size: 5, key: randomBytes(32) });

  it("round-trips a Khmer name and hides its length", async () => {
    const key = await headerKey();
    const file = ids();
    const input = header("របាយការណ៍.pdf");
    const sealed = await encryptHeader(input, key, file);
    expect(await decryptHeader(sealed, key, file)).toEqual(input);
    expect((await encryptHeader(header("a.pdf"), key, file)).length).toBe(sealed.length);
  });
  it("cannot be moved to another file, member or session", async () => {
    const key = await headerKey();
    const file = ids();
    const sealed = await encryptHeader(header("a.pdf"), key, file);
    for (const field of ["fileId", "memberId", "sessionId"] as const) {
      await expect(decryptHeader(sealed, key, { ...file, [field]: crypto.randomUUID() })).rejects.toThrow();
    }
  });
  it("keeps the longest name within the database limit, extension included", async () => {
    const key = await headerKey();
    const file = ids();
    const sealed = await encryptHeader(header(`${"ក".repeat(900)}.pdf`), key, file);
    expect(sealed.length).toBeLessThanOrEqual(6000);
    expect((await decryptHeader(sealed, key, file)).name).toMatch(/\.pdf$/);
  });
  it("rejects a malformed uuid", () => expect(() => uuidBytes("nope")).toThrow());
});
