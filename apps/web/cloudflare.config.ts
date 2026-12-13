// Cloudflare configuration (cf/config format, read by @cloudflare/vite-plugin v2).
import { defineConfig } from "cf/config";
import * as entrypoint from "./src/worker.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "eightway",
    compatibilityDate: "2026-12-01",
    entrypoint,
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/ws/*"] },
  },
});
