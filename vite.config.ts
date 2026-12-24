import { cpSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { loadEnv, type Plugin } from "vite";
import { configDefaults, defineConfig } from "vitest/config";

/** Hosts the PDF.js character maps, fonts and decoders with the app. */
function pdfjsAssets(): Plugin {
  return {
    name: "pdfjs-assets",
    configResolved() {
      for (const folder of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
        cpSync(`node_modules/pdfjs-dist/${folder}`, `public/pdfjs/${folder}`, {
          recursive: true,
          // QuickJS runs scripts inside PDFs, which this app never does.
          filter: (source) => !/quickjs/i.test(source),
        });
      }
    },
  };
}

/** Adds the content security policy to the built page, so it applies on any host. */
function contentSecurityPolicy(env: Record<string, string>): Plugin {
  return {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml() {
      const api = new URL(env.VITE_SUPABASE_URL!);
      const storage = api.origin.replace(/^(https:\/\/[a-z0-9]+)\.supabase\.co$/, "$1.storage.supabase.co");
      const turnstile = env.VITE_TURNSTILE_SITE_KEY ? " https://challenges.cloudflare.com" : "";
      const connect = new Set([api.origin, api.origin.replace(/^http/, "ws"), storage]);
      const policy = [
        "default-src 'none'",
        // WebAssembly decodes HEIC photos and some PDF images.
        `script-src 'self' 'wasm-unsafe-eval'${turnstile}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' blob: data:",
        "media-src blob:",
        "font-src 'self' data:",
        "worker-src 'self' blob:",
        `connect-src 'self' ${[...connect].join(" ")}`,
        `frame-src ${turnstile.trim() || "'none'"}`,
        "base-uri 'none'",
        "form-action 'none'",
      ].join("; ");
      return [
        {
          tag: "meta",
          attrs: { "http-equiv": "Content-Security-Policy", content: policy },
          injectTo: "head-prepend",
        },
      ];
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    plugins: [vue(), tailwindcss(), pdfjsAssets(), contentSecurityPolicy(env)],
    worker: { format: "es" },
    build: {
      target: "es2022",
      // PDF.js and the HEIC converter are large, and load only when a file needs them.
      chunkSizeWarningLimit: 3500,
    },
    test: { exclude: [...configDefaults.exclude, "tests/e2e/**"], testTimeout: 30_000 },
  };
});
