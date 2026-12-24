import { execFileSync } from "node:child_process";
import {
  test as base, chromium, devices, expect, webkit, type Browser, type BrowserContext, type Page,
} from "@playwright/test";
import jsQR from "jsqr";
import { PNG } from "pngjs";

export function sql(query: string): string {
  return execFileSync(
    "docker",
    ["exec", "-i", "supabase_db_Quick-Drop", "psql", "-U", "postgres", "-qtA", "-v", "ON_ERROR_STOP=1"],
    { input: query, encoding: "utf8" },
  ).trim();
}

/** Reads the code from the pixels on screen, as a phone camera does. */
export async function scan(pc: Page): Promise<string> {
  const code = pc.getByRole("img", { name: /QR/ });
  await expect(code).toBeVisible();
  const { data, width, height } = PNG.sync.read(await code.locator("..").screenshot());
  const result = jsQR(new Uint8ClampedArray(data), width, height);
  if (!result) throw new Error("the QR code could not be read");
  return result.data;
}

interface Fixtures {
  pc: Page;
  newPhone: () => Promise<Page>;
  /** Everything either browser wrote to its console. */
  logs: string[];
}

export const test = base.extend<Fixtures>({
  logs: async ({}, use) => {
    const logs: string[] = [];
    await use(logs);
    const blocked = logs.filter((line) => /Content.Security.Policy|Refused to|pageerror/i.test(line));
    expect(blocked, "no policy violations or uncaught errors").toEqual([]);
  },
  pc: async ({ browser, logs }, use) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await context.newPage();
    watch(page, logs);
    await use(page);
    await context.close();
  },
  newPhone: async ({ logs }, use, info) => {
    const name = info.project.metadata.phone as "webkit" | "chromium";
    const browser: Browser = await { webkit, chromium }[name].launch();
    const contexts: BrowserContext[] = [];
    await use(async () => {
      const device = devices[name === "webkit" ? "iPhone 15" : "Pixel 7"];
      const context = await browser.newContext({ ...device, locale: "en-US" });
      contexts.push(context);
      const page = await context.newPage();
      watch(page, logs);
      return page;
    });
    await Promise.all(contexts.map((context) => context.close()));
    await browser.close();
  },
});

function watch(page: Page, logs: string[]) {
  page.on("console", (message) => logs.push(message.text()));
  page.on("pageerror", (error) => logs.push(`pageerror ${error.message}`));
}

export async function startSession(pc: Page): Promise<string> {
  await pc.goto("/");
  await pc.getByRole("button", { name: "Start session" }).click();
  return scan(pc);
}

export async function connect(pc: Page, phone: Page): Promise<string> {
  const url = await startSession(pc);
  await phone.goto(url);
  await expect(phone.getByRole("heading", { name: "Connected to the meeting room PC" })).toBeVisible();
  return url;
}

export { expect };
