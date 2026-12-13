// Cloudflare configuration (cf/config format, read by @cloudflare/vite-plugin v2 and the cf CLI).
// `cf deploy --mode dev` deploys the "eightway-dev" Worker; production mode deploys "eightway".
import { defineConfig } from "cf/config";
import * as entrypoint from "./src/worker.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => ({
  worker: {
    name: mode === "production" ? "eightway" : `eightway-${mode ?? "dev"}`,
    compatibilityDate: "2026-12-01",
    entrypoint,
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/ws/*"] },
  },
}));
