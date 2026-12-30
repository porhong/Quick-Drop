import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { connect, expect, scan, sessionOf, sql, startSession, test } from "./helpers";

const fixture = (name: string, as = name) => ({
  name: as,
  mimeType: "application/octet-stream",
  buffer: readFileSync(`tests/fixtures/${name}`),
});
const text = (name: string, content: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from(content) });
const send = (phone: Page, files: ReturnType<typeof fixture>[]) =>
  phone.getByTestId("files").setInputFiles(files);
const open = (pc: Page, name: string) => pc.getByRole("button", { name: `Open ${name}` }).click();
const close = (pc: Page) => pc.getByRole("button", { name: "Close preview" }).click();
/** Share of the canvas that is not white, to prove a page was really drawn. */
const inkOn = (pc: Page) =>
  pc.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    if (!canvas.width) return 0; // The last page was freed and the next is still being drawn.
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    let ink = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i]! < 128) ink++;
    return ink / (data.length / 4);
  });

test("sends, previews and downloads each kind of file", async ({ pc, newPhone, logs }, info) => {
  const phone = await newPhone();
  const url = await connect(pc, phone);
  expect(phone.url()).toMatch(/\/join$/);

  const files = [
    fixture("photo.jpg"), fixture("photo.heic"), fixture("clip.webm"), fixture("khmer.pdf", "របាយការណ៍.pdf"),
    text("slides.pptx", "PK\u0003\u0004 not really slides"), text("page.pdf", "<!doctype html><h1>Injected</h1>"),
  ];
  await send(phone, files);
  await expect(phone.locator('[data-status="done"]')).toHaveCount(files.length, { timeout: 60_000 });
  await expect(pc.getByRole("button", { name: /^Open / })).toHaveCount(files.length);
  await pc.screenshot({ path: info.outputPath("pc-active.png") });
  await phone.screenshot({ path: info.outputPath("phone-sent.png") });

  for (const name of ["photo.jpg", "photo.heic"]) {
    await open(pc, name);
    const image = pc.getByRole("img", { name });
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(640);
    await close(pc);
  }

  await open(pc, "clip.webm");
  await expect.poll(() => pc.locator("video").evaluate((video: HTMLVideoElement) => video.videoWidth)).toBe(640);
  await close(pc);

  await open(pc, "របាយការណ៍.pdf");
  await expect(pc.getByText("Page 1 of 2")).toBeVisible();
  await expect.poll(() => inkOn(pc)).toBeGreaterThan(0.005);
  await pc.screenshot({ path: info.outputPath("pc-khmer-pdf.png") });
  await pc.keyboard.press("PageDown");
  await expect(pc.getByText("Page 2 of 2")).toBeVisible();
  await pc.keyboard.press("Escape");

  for (const name of ["slides.pptx", "page.pdf"]) {
    await open(pc, name);
    if (name === "page.pdf") await expect(pc.getByText("Injected")).toHaveCount(0);
    await expect(pc.getByText("This file type cannot be shown here")).toBeVisible();
    await close(pc);
  }

  const download = pc.waitForEvent("download");
  await pc.getByRole("button", { name: "Download photo.jpg" }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe("photo.jpg");
  expect(readFileSync(await saved.path()).equals(files[0]!.buffer)).toBe(true);

  // No name, key or secret in a log, in browser storage or on the server.
  const secrets = [...new URL(url).hash.slice(1).split("&").map((part) => part.slice(2)), "photo", "slides", "របាយការណ៍"];
  const storage = await Promise.all(
    [pc, phone].map((page) => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))),
  );
  const server = sql(`select json_agg(f) from files f where session_id = '${sessionOf(pc)}'`)
    + sql(`select json_agg(o) from storage.objects o where name like '${sessionOf(pc)}/%'`);
  expect(server).toContain(sessionOf(pc));
  for (const secret of secrets) {
    expect(logs.join("\n")).not.toContain(secret);
    expect(storage.join("\n")).not.toContain(secret);
    expect(server).not.toContain(secret);
  }

  await pc.getByRole("button", { name: "End session" }).click();
  await pc.getByRole("alertdialog").getByRole("button", { name: "End session" }).click();
  await expect(pc.getByRole("heading", { name: "Session ended" })).toBeVisible();
  await expect(phone.getByRole("heading", { name: "This session has ended" })).toBeVisible();
  await pc.screenshot({ path: info.outputPath("pc-ended.png") });
});

test("resumes a 45 MB upload after the connection drops", async ({ pc, newPhone }) => {
  const phone = await newPhone();
  await connect(pc, phone);
  // Count bytes sent, and slow the upload enough to interrupt it halfway.
  let patches = 0;
  await phone.route("**/upload/resumable**", async (route) => {
    if (route.request().method() === "PATCH") patches++;
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.continue().catch(() => {});
  });
  const buffer = randomBytes(45 * 1024 * 1024);
  const path = test.info().outputPath("big.bin");
  await import("node:fs/promises").then((fs) => fs.writeFile(path, buffer));
  await phone.getByTestId("files").setInputFiles(path);
  await expect(phone.getByText(/Sending, [2-6]\d%/)).toBeVisible({ timeout: 60_000 });
  await phone.context().setOffline(true);
  await expect(phone.getByText("Connection lost")).toBeVisible({ timeout: 60_000 });
  await phone.context().setOffline(false);
  await expect(phone.locator('[data-status="done"]')).toHaveCount(1, { timeout: 180_000 });
  // 45 MB is 8 parts of 6 MB, the first sent on creation. Starting over would need far more.
  expect(patches).toBeLessThan(13);

  const download = pc.waitForEvent("download");
  await pc.getByRole("button", { name: "Download big.bin" }).click();
  const hash = (data: Buffer) => createHash("sha256").update(data).digest("hex");
  expect(hash(readFileSync(await (await download).path()))).toBe(hash(buffer));
});

test("a code works once, and a fresh one replaces it", async ({ pc, newPhone }, info) => {
  const url = await startSession(pc);
  await pc.screenshot({ path: info.outputPath("pc-waiting.png") });
  const [first, second] = [await newPhone(), await newPhone()];
  await first.goto(url);
  await expect(first.getByRole("heading", { name: /Connected/ })).toBeVisible();
  await second.goto(url);
  await expect(second.getByRole("heading", { name: /expired or was already used/ })).toBeVisible();
  await expect(second.getByRole("heading", { name: "Scan again" })).toBeVisible();
  await second.screenshot({ path: info.outputPath("phone-expired.png") });

  const fresh = await scan(pc);
  expect(fresh).not.toBe(url);
  await second.goto(fresh);
  await expect(second.getByRole("heading", { name: /Connected/ })).toBeVisible();
  await expect(pc.getByText("2 of 5 phones connected")).toBeVisible();
});

test("replaces the code when it expires", async ({ pc }) => {
  await pc.clock.install();
  const url = await startSession(pc);
  await pc.clock.fastForward("05:02");
  await expect(async () => {
    await pc.clock.runFor(1000);
    expect(await scan(pc)).not.toBe(url);
  }).toPass();
});

test("the phone stops if the PC public key was replaced", async ({ pc, newPhone }) => {
  const url = await startSession(pc);
  sql(`update sessions set public_key = translate(public_key, 'AB', 'BA') where id = '${sessionOf(pc)}'`);
  const phone = await newPhone();
  await phone.goto(url);
  await expect(phone.getByRole("heading", { name: "Security check failed" })).toBeVisible();
  expect(sql(`select count(*) from session_members where session_id = '${sessionOf(pc)}' and kem_ciphertext is not null`)).toBe("0");
});

test("the PC blocks a phone that does not know the QR secret", async ({ pc, newPhone }) => {
  const url = await startSession(pc);
  const phone = await newPhone();
  await phone.goto(url.replace(/s=[^&]+/, `s=${randomBytes(32).toString("base64url")}`));
  await expect(pc.getByText("A phone was blocked", { exact: false })).toBeVisible();
  await expect(phone.getByRole("heading", { name: "Connecting securely" })).toBeVisible();
  expect(sql(`select count(*) from session_members where session_id = '${sessionOf(pc)}' and confirmed_at is not null`)).toBe("0");
});

test("opens a password-protected PDF and pages through 200 slides", async ({ pc, newPhone }, info) => {
  const phone = await newPhone();
  await connect(pc, phone);
  await send(phone, [fixture("password.pdf"), fixture("long.pdf")]);
  await expect(phone.locator('[data-status="done"]')).toHaveCount(2);

  await open(pc, "password.pdf");
  await pc.getByLabel("Password", { exact: true }).fill("wrong");
  await pc.getByRole("button", { name: "Open PDF" }).click();
  await expect(pc.getByText("That password is not correct.")).toBeVisible();
  await pc.screenshot({ path: info.outputPath("pc-password.png") });
  await pc.getByLabel("Password", { exact: true }).fill("meeting");
  await pc.getByLabel("Password", { exact: true }).press("Enter");
  await expect(pc.getByText("Page 1 of 2")).toBeVisible();

  await pc.getByRole("button", { name: "Next file" }).click();
  await expect(pc.getByText("Page 1 of 200")).toBeVisible();
  for (let i = 0; i < 40; i++) await pc.keyboard.press("PageDown");
  await expect(pc.getByText("Page 41 of 200")).toBeVisible();
  await pc.keyboard.press("End");
  await expect(pc.getByText("Page 200 of 200")).toBeVisible();
  await expect.poll(() => inkOn(pc)).toBeGreaterThan(0.001);
  await pc.getByRole("button", { name: "Zoom in" }).click();
  await expect(pc.getByText("125%")).toBeVisible();
});

test("refuses files over the limit and cancels an upload", async ({ pc, newPhone }) => {
  const phone = await newPhone();
  await connect(pc, phone);
  const path = test.info().outputPath("huge.bin");
  await import("node:fs/promises").then((fs) => fs.writeFile(path, Buffer.alloc(45 * 1024 * 1024 + 1)));
  await phone.getByTestId("files").setInputFiles(path);
  await expect(phone.getByText("Larger than 45 MB")).toBeVisible();

  await phone.route("**/upload/resumable**", () => {});
  await send(phone, [text("stop.txt", "x")]);
  await expect(phone.getByText(/Sending/)).toBeVisible();
  await phone.getByRole("button", { name: "Cancel stop.txt" }).click();
  await expect(phone.getByText("stop.txt")).toHaveCount(0);
  await phone.unroute("**/upload/resumable**");
  // The queue carries on, and the cancelled file gave its place back.
  await send(phone, [text("next.txt", "y")]);
  await expect(pc.getByRole("button", { name: "Open next.txt" })).toBeVisible();
  await expect
    .poll(() => sql(`select count(*) from files where session_id = '${sessionOf(pc)}' and status = 'pending'`))
    .toBe("0");
});

test("works in Khmer", async ({ pc, newPhone }, info) => {
  await pc.goto("/");
  await pc.screenshot({ path: info.outputPath("pc-ready.png") });
  await pc.getByRole("combobox", { name: "Language" }).click();
  await pc.getByRole("option", { name: "ខ្មែរ" }).click();
  await expect(pc.locator("html")).toHaveAttribute("lang", "km");
  await pc.getByRole("button", { name: "ចាប់ផ្តើមវគ្គ" }).click();
  const url = await scan(pc);
  await pc.screenshot({ path: info.outputPath("pc-waiting-km.png") });
  const phone = await newPhone();
  await phone.goto(url);
  await phone.getByRole("combobox", { name: "Language" }).click();
  await phone.getByRole("option", { name: "ខ្មែរ" }).click();
  await expect(phone.getByRole("button", { name: "ជ្រើសរើសរូបថត" })).toBeVisible();
  await phone.screenshot({ path: info.outputPath("phone-ready-km.png") });
});
