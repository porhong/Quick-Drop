import { NOTE_MAGIC } from "./note";

export type FileKind = "image" | "heic" | "pdf" | "video" | "note" | "other";

export interface DetectedKind {
  kind: FileKind;
  /** A fixed, safe type for display. Never the type the phone claimed. */
  mime: string;
}

const OTHER: DetectedKind = { kind: "other", mime: "application/octet-stream" };
const HEIC_BRANDS = ["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"];
const VIDEO_BRANDS = /^(isom|iso[2-9]|mp4[12]|avc1|M4V |qt {2}|dash|MSNV|3gp|3g2|f4v )/;

/** Decides the kind from the file's own first bytes. HTML and SVG are always "other". */
export function detectKind(head: Uint8Array): DetectedKind {
  const ascii = (start: number, end: number) => String.fromCharCode(...head.subarray(start, end));
  const starts = (...bytes: number[]) => bytes.every((byte, i) => head[i] === byte);

  if (starts(0xff, 0xd8, 0xff)) return { kind: "image", mime: "image/jpeg" };
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { kind: "image", mime: "image/png" };
  if (/^GIF8[79]a/.test(ascii(0, 6))) return { kind: "image", mime: "image/gif" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { kind: "image", mime: "image/webp" };
  if (ascii(0, NOTE_MAGIC.length) === NOTE_MAGIC) return { ...OTHER, kind: "note" };
  if (ascii(0, 5) === "%PDF-") return { kind: "pdf", mime: "application/pdf" };
  if (starts(0x1a, 0x45, 0xdf, 0xa3) && ascii(0, 64).includes("webm")) {
    return { kind: "video", mime: "video/webm" };
  }
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (HEIC_BRANDS.includes(brand)) {
      // AVIF can share the generic "mif1" brand; the converter cannot read it.
      return ascii(16, 64).includes("avif") ? OTHER : { kind: "heic", mime: "image/heic" };
    }
    if (VIDEO_BRANDS.test(brand)) return { kind: "video", mime: "video/mp4" };
  }
  return OTHER;
}

export async function detectBlobKind(blob: Blob): Promise<DetectedKind> {
  return detectKind(new Uint8Array(await blob.slice(0, 64).arrayBuffer()));
}

/** Makes a received name safe to show and to save. */
export function safeFileName(name: string): string {
  const clean = name
    // Control characters, and marks that can visually reverse an extension.
    .replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/^[.\s]+|[.\s]+$/g, "");
  return clean || "file";
}
