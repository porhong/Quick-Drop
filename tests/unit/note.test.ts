import { describe, expect, it } from "vitest";
import { detectBlobKind } from "../../src/lib/file-kind";
import { createNote, NOTE_FIELDS, NOTE_MAGIC, noteTypeOf, readNote, webAddress, type NoteType } from "../../src/lib/note";
import en from "../../src/i18n/en";

const raw = (value: unknown) => new Blob([NOTE_MAGIC + JSON.stringify(value)]);

describe("notes", () => {
  it.each(Object.keys(NOTE_FIELDS) as NoteType[])("sends and reads a %s", async (type) => {
    const values = Object.fromEntries(NOTE_FIELDS[type].map(({ key }) => [key, `ខ្មែរ "${key}"\n<b>`]));
    const file = createNote(type, values);
    const note = await readNote(file);
    expect(note.type).toBe(type);
    expect(Object.fromEntries(note.values.map(({ key, value }) => [key, value]))).toEqual(values);
    expect(noteTypeOf(file.name)).toBe(type);
    expect((await detectBlobKind(file)).kind).toBe("note");
  });

  it("hides secrets and passwords", async () => {
    const hidden = async (type: NoteType, values: Record<string, string>) =>
      (await readNote(createNote(type, values))).values.filter((field) => field.hidden).map(({ key }) => key);
    expect(await hidden("secret", { secret: "a" })).toEqual(["secret"]);
    expect(await hidden("login", { username: "a", password: "b" })).toEqual(["password"]);
    expect(await hidden("wifi", { network: "a", password: "b" })).toEqual(["password"]);
  });

  it("does not give away a password's length", () => {
    expect(createNote("secret", { secret: "a" }).size).toBe(createNote("secret", { secret: "a".repeat(200) }).size);
  });

  it("leaves out empty and unknown fields", async () => {
    expect((await readNote(createNote("wifi", { network: "Office", password: "" }))).values).toHaveLength(1);
    const note = await readNote(raw({ type: "text", values: { text: "hi", extra: "x" } }));
    expect(note.values).toEqual([{ key: "text", value: "hi", hidden: false }]);
  });

  it("rejects anything that is not a valid note", async () => {
    for (const bad of [null, {}, { type: "toString", values: {} }, { type: "text" }, { type: "text", values: { text: 5 } }]) {
      await expect(readNote(raw(bad))).rejects.toThrow();
    }
    await expect(readNote(new Blob(["hello"]))).rejects.toThrow();
    await expect(readNote(raw({ type: "text", values: { text: "a".repeat(300_000) } }))).rejects.toThrow();
    expect(noteTypeOf("report.pdf")).toBeNull();
    expect(noteTypeOf("constructor.qdnote")).toBeNull();
  });
});

it("accepts only web addresses as links", () => {
  expect(webAddress(" example.com/a ")).toBe("https://example.com/a");
  expect(webAddress("example.com:8080")).toBe("https://example.com:8080/");
  expect(webAddress("http://example.com")).toBe("http://example.com/");
  for (const bad of ["", "javascript:alert(1)", "javascript://x/%0aalert(1)", "data:text/html,x", "file:///c:/x", "https://bank.com@evil.com", "two words"]) {
    expect(webAddress(bad)).toBeNull();
  }
});

it("names every note type and field", () => {
  for (const [type, fields] of Object.entries(NOTE_FIELDS)) {
    expect(en.share.types).toHaveProperty(type);
    for (const { key } of fields) expect(en.share.fields).toHaveProperty(key);
  }
});
