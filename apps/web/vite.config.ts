import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";
import { mapSave } from "./dev/map-save.ts";

export default defineConfig({
  // mapSave first, so its endpoint answers before the Worker's asset handling does.
  plugins: [mapSave(), cloudflare()],
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
});
