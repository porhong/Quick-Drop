import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { randomBytes, toHex } from "../../src/crypto/bytes";
import { detectKind, safeFileName } from "../../src/lib/file-kind";
import { formatClock } from "../../src/lib/format";
import { buildJoinUrl, parseJoinHash, parseJoinUrl } from "../../src/lib/join-link";
import { singleFlight } from "../../src/lib/single-flight";
import en from "../../src/i18n/en";
import km from "../../src/i18n/km";

describe("detectKind", () => {
  const text = (value: string) => detectKind(new TextEncoder().encode(value)).kind;
  it.each([
    ["photo.jpg", "image"], ["photo.heic", "heic"], ["khmer.pdf", "pdf"], ["clip.webm", "video"],
  ])("reads %s as %s", (name, kind) => {
    expect(detectKind(readFileSync(`tests/fixtures/${name}`).subarray(0, 64)).kind).toBe(kind);
  });
  it("never displays HTML, SVG, Office files or short input", () => {
    expect(text("<!doctype html><script>alert(1)</script>")).toBe("other");
    expect(text('<svg xmlns="http://www.w3.org/2000/svg">')).toBe("other");
    expect(text("PK\u0003\u0004 word/document.xml")).toBe("other");
    expect(text("")).toBe("other");
  });
  it("reads iPhone video as video", () => expect(text("\0\0\0\u0014ftypqt  \0\0\0\0")).toBe("video"));
});

describe("safeFileName", () => {
  it("removes paths, control characters and reversed extensions", () => {
    expect(safeFileName("../../etc/passwd")).toBe("_.._etc_passwd");
    expect(safeFileName("invoice\u202Efdp.exe")).toBe("invoicefdp.exe");
    expect(safeFileName(" .. ")).toBe("file");
    expect(safeFileName("របាយការណ៍.pdf")).toBe("របាយការណ៍.pdf");
  });
});

describe("join link", () => {
  it("round-trips and keeps everything after the hash", () => {
    const link = { token: randomBytes(32), secret: randomBytes(32), fingerprint: randomBytes(32) };
    const url = new URL(buildJoinUrl("https://drop.example", link));
    expect(url.pathname + url.search).toBe("/join");
    expect(parseJoinHash(url.hash)).toEqual({ ...link, token: toHex(link.token) });
  });
  it("accepts a scanned code only for this site's join page", () => {
    const site = "https://drop.example";
    const link = { token: randomBytes(32), secret: randomBytes(32), fingerprint: randomBytes(32) };
    const url = buildJoinUrl(site, link);
    expect(parseJoinUrl(url, site)).toEqual({ ...link, token: toHex(link.token) });
    expect(parseJoinUrl(url, "https://other.example")).toBeNull();
    expect(parseJoinUrl(url.replace("/join", "/about"), site)).toBeNull();
    expect(parseJoinUrl(`${site}/join`, site)).toBeNull();
    expect(parseJoinUrl("WIFI:S:Office;;", site)).toBeNull();
  });
  it("rejects damaged links", () => {
    expect(parseJoinHash("")).toBeNull();
    expect(parseJoinHash("#t=12&s=ab&f=cd")).toBeNull();
    expect(parseJoinHash(`#t=${"a".repeat(64)}&s=%%%&f=!!`)).toBeNull();
  });
});

it("singleFlight runs once more for calls made during a run", async () => {
  let runs = 0;
  const task = singleFlight(async () => {
    runs++;
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
  await Promise.all([task(), task(), task()]);
  expect(runs).toBe(2);
});

it("formats the countdown", () => expect(formatClock(299_001)).toBe("5:00"));

it("has every placeholder in both languages", () => {
  const flat = (value: object, path = ""): Array<[string, string]> =>
    Object.entries(value).flatMap(([key, child]) =>
      typeof child === "string"
        ? [[path + key, [...new Set(child.match(/\{\w+\}/g))].sort().join()] as [string, string]]
        : flat(child, `${path}${key}.`),
    );
  expect(flat(km)).toEqual(flat(en));
});
