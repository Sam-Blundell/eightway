import { defineConfig } from "vitest/config";

// Plain Node tests; the Cloudflare plugin isn't needed here.
export default defineConfig({ test: { include: ["src/**/*.test.ts"] } });
