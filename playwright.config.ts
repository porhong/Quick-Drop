import { defineConfig } from "@playwright/test";

/** Needs the local Supabase stack (`supabase start`). Tests the production build. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://localhost:4173", locale: "en-US", trace: "retain-on-failure" },
  webServer: {
    command:
      "npx vite build --mode localstack --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    { name: "phone-webkit", metadata: { phone: "webkit" } },
    { name: "phone-chromium", metadata: { phone: "chromium" } },
  ],
});
