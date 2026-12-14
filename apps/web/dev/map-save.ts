// A dev-server endpoint for the map editor's save: POST /__dev/maps/<name> with
// { map: base64 .ewmap, lines: [edits as typed] }. Only exists while `vite dev` runs,
// so the dev site and real deploys have no way to write maps.
//
// The saving itself runs in Bun (scripts/map-save.ts), through the same code as
// `bun run map`. Node loads this config by stripping types only, and can't run the
// engine's TypeScript directly.
import { spawn } from "node:child_process";
import type { IncomingMessage } from "node:http";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const SAVER = fileURLToPath(new URL("../../../scripts/map-save.ts", import.meta.url).href);
const LIMIT = 64 * 1024 * 1024;

export function mapSave(): Plugin {
  return {
    name: "eightway-map-save",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__dev/maps/", async (req, res) => {
        const reply = (status: number, body: string) => {
          res.statusCode = status;
          res.setHeader("content-type", "application/json");
          res.end(body);
        };
        if (req.method !== "POST") return reply(405, JSON.stringify({ ok: false, error: "POST a map here" }));
        const name = (req.url ?? "").replace(/^\//, "").split("?")[0];
        try {
          const out = await run(name, await read(req));
          reply(200, out.trim() || JSON.stringify({ ok: false, error: "the saver said nothing" }));
        } catch (e) {
          reply(500, JSON.stringify({ ok: false, error: (e as Error).message }));
        }
      });
    },
  };
}

function run(name: string, body: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn("bun", [SAVER, name], { stdio: ["pipe", "pipe", "inherit"] });
    let out = "";
    p.stdout.on("data", (d: Buffer) => {
      out += d.toString();
    });
    p.on("error", reject);
    p.on("close", () => resolve(out));
    p.stdin.end(body);
  });
}

function read(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > LIMIT) reject(new Error("too big"));
      else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
