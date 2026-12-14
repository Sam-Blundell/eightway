// Where maps are kept, and the one way they're saved: used by the map tool and by the
// editor's save (through the dev server). Maps are files in the repo for now; keeping
// reading and saving here means they can move somewhere else later without changing
// the format, the tool or the editor. Node APIs only, so Vite's config can load it too.
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeMap, encodeMap, type WorldMap } from "@eightway/engine-shared";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const MAPS = join(ROOT, "apps/web/public/maps");
export const HISTORY = join(ROOT, ".map-history");
const KEEP_HISTORY = 30;

export const isMapName = (name: string) => /^[a-z0-9-]+$/.test(name);
export const mapFile = (name: string) => join(MAPS, `${name}.ewmap`);
export const changesFile = (path: string) => path.replace(/\.ewmap$/, ".changes.txt");
export const historyDir = (path: string) => join(HISTORY, basename(path, ".ewmap"));

export function readMap(path: string): WorldMap {
  return decodeMap(new Uint8Array(readFileSync(path)));
}

/** A map's change lines; give the .ewmap path, or a history snapshot's .log path. */
export function readChanges(path: string): string[] {
  const p = path.endsWith(".ewmap") ? changesFile(path) : path;
  return existsSync(p) ? readFileSync(p, "utf8").split("\n").filter(Boolean) : [];
}

/**
 * Write a map and add what was done to its changes file. The version it replaces goes
 * into .map-history (not committed) for undo. `fresh` starts a new changes file.
 */
export function saveMap(path: string, map: WorldMap | Uint8Array, done: string | string[], { fresh = false } = {}) {
  const bytes = map instanceof Uint8Array ? map : encodeMap(map);
  mkdirSync(dirname(path), { recursive: true });
  if (existsSync(path)) {
    const dir = historyDir(path);
    mkdirSync(dir, { recursive: true });
    const all = snapshots(dir);
    const n = (all.at(-1) ?? 0) + 1;
    copyFileSync(path, join(dir, `${n}.ewmap`));
    writeFileSync(
      join(dir, `${n}.log`),
      readChanges(path)
        .map((l) => `${l}\n`)
        .join(""),
    );
    for (const old of all.slice(0, Math.max(0, all.length + 1 - KEEP_HISTORY))) {
      rmSync(join(dir, `${old}.ewmap`));
      rmSync(join(dir, `${old}.log`), { force: true });
    }
  }
  writeFileSync(path, bytes);
  const stamp = new Date().toISOString().slice(0, 19);
  const lines = (Array.isArray(done) ? done : [done]).map((l) => `${stamp} ${l}\n`).join("");
  if (fresh) writeFileSync(changesFile(path), lines);
  else appendFileSync(changesFile(path), lines);
}

/** Saved versions of a map in .map-history, oldest first. */
export function snapshots(dir: string): number[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".ewmap"))
    .map((f) => Number(basename(f, ".ewmap")))
    .sort((a, b) => a - b);
}
