import { defineConfig } from "@playwright/test";
import { loadEnv } from "vite";
import local from "./playwright.config";
import { assertLinkedTo } from "./tests/sql";

/** The same tests against the linked project in `.env.local`, over the real network. */
assertLinkedTo(loadEnv("production", process.cwd()).VITE_SUPABASE_URL!);
process.env.QUICK_DROP_REMOTE = "1";

// Spread, not defineConfig(local, …): that would start both web servers.
export default defineConfig({
  ...local,
  timeout: 300_000,
  expect: { timeout: 30_000 },
  fullyParallel: true,
  workers: 3,
  webServer: {
    command: "npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
