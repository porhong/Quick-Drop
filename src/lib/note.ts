/**
 * Text, links, logins and the like. A note travels as a small file, so it gets the
 * same encryption, limits and deletion as any other file.
 */
export interface NoteField {
  key: string;
  /** Covered on the PC until someone shows it: meeting room screens are often shared. */
  hidden?: boolean;
  optional?: boolean;
  multiline?: boolean;
  input?: "url" | "tel" | "email";
  maxLength?: number;
}

export const NOTE_FIELDS = {
  text: [{ key: "text", multiline: true, maxLength: 20_000 }],
  link: [{ key: "url", input: "url", maxLength: 2000 }],
  secret: [{ key: "secret", hidden: true }],
  login: [{ key: "username" }, { key: "password", hidden: true }],
  wifi: [{ key: "network" }, { key: "password", hidden: true, optional: true }],
  contact: [
    { key: "name" },
    { key: "phone", input: "tel", optional: true },
    { key: "email", input: "email", optional: true },
  ],
} satisfies Record<string, NoteField[]>;

export type NoteType = keyof typeof NOTE_FIELDS;

export interface Note {
  type: NoteType;
  values: Array<{ key: string; value: string; hidden: boolean }>;
}

export const NOTE_MAGIC = "QDNOTE1\n";
const EXTENSION = ".qdnote";
/** Spaces fill a note up to a multiple of this, so its size does not give away a password's length. */
const BLOCK_BYTES = 512;
const MAX_NOTE_BYTES = 256 * 1024;

const isNoteType = (value: unknown): value is NoteType =>
  typeof value === "string" && Object.hasOwn(NOTE_FIELDS, value);

export const noteFields = (type: NoteType): NoteField[] => NOTE_FIELDS[type];

export function createNote(type: NoteType, values: Record<string, string>): File {
  const filled = noteFields(type).flatMap(({ key }) => (values[key] ? [[key, values[key]]] : []));
  const body = new TextEncoder().encode(
    NOTE_MAGIC + JSON.stringify({ type, values: Object.fromEntries(filled) }),
  );
  const padded = new Uint8Array(Math.ceil(body.length / BLOCK_BYTES) * BLOCK_BYTES).fill(0x20);
  padded.set(body);
  return new File([padded], type + EXTENSION, { type: "application/octet-stream" });
}

/** Reads a decrypted note. Throws when it is not one, and drops anything it does not know. */
export async function readNote(blob: Blob): Promise<Note> {
  if (blob.size > MAX_NOTE_BYTES) throw new Error("note too large");
  const text = await blob.text();
  if (!text.startsWith(NOTE_MAGIC)) throw new Error("not a note");
  const data = JSON.parse(text.slice(NOTE_MAGIC.length)) as { type?: unknown; values?: Record<string, unknown> } | null;
  if (!data || !isNoteType(data.type)) throw new Error("unknown note");
  const values = noteFields(data.type).flatMap(({ key, hidden = false }) => {
    const value = data.values?.[key];
    return typeof value === "string" && value ? [{ key, value, hidden }] : [];
  });
  if (!values.length) throw new Error("empty note");
  return { type: data.type, values };
}

/** A hint from the name, for lists only. The preview reads the note's own bytes. */
export function noteTypeOf(name: string): NoteType | null {
  const type = name.endsWith(EXTENSION) ? name.slice(0, -EXTENSION.length) : null;
  return isNoteType(type) ? type : null;
}

/** A complete web address, or null for anything that is not http or https. */
export function webAddress(value: string): string | null {
  const text = value.trim();
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    return ["http:", "https:"].includes(url.protocol) && !url.username ? url.href : null;
  } catch {
    return null;
  }
}
