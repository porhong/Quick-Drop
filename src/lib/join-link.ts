import { fromBase64Url, toBase64Url, toHex, type Bytes } from "../crypto/bytes";

export interface JoinLink {
  /** Sent to the server, which stores only its hash. */
  token: string;
  /** Never sent anywhere. */
  secret: Bytes;
  /** SHA-256 of the PC public key. */
  fingerprint: Bytes;
}

export function buildJoinUrl(
  origin: string,
  link: { token: Bytes; secret: Bytes; fingerprint: Bytes },
): string {
  const t = toHex(link.token);
  return `${origin}/join#t=${t}&s=${toBase64Url(link.secret)}&f=${toBase64Url(link.fingerprint)}`;
}

export function parseJoinHash(hash: string): JoinLink | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const [t, s, f] = [params.get("t"), params.get("s"), params.get("f")];
  if (!t || !s || !f || !/^[0-9a-f]{64}$/.test(t)) return null;
  try {
    const secret = fromBase64Url(s);
    const fingerprint = fromBase64Url(f);
    if (secret.length !== 32 || fingerprint.length !== 32) return null;
    return { token: t, secret, fingerprint };
  } catch {
    return null;
  }
}

/** Reads a scanned code. Only a join link of this same site counts. */
export function parseJoinUrl(text: string, origin: string): JoinLink | null {
  if (!URL.canParse(text)) return null;
  const url = new URL(text);
  return url.origin === origin && url.pathname === "/join" ? parseJoinHash(url.hash) : null;
}

let captured: JoinLink | null = null;

/**
 * Takes the pairing values out of the address bar. Runs before the router
 * starts, so the secret never reaches the history or a route object.
 */
export function captureJoinLink(): boolean {
  if (location.pathname !== "/join" || !location.hash) return false;
  captured = parseJoinHash(location.hash);
  history.replaceState(history.state, "", location.pathname);
  return captured !== null;
}

/** Returns the scanned link once. */
export function takeJoinLink(): JoinLink | null {
  const link = captured;
  captured = null;
  return link;
}
