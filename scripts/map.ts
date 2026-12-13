// The map tool. Run `bun run map help` for commands.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { decodeMap, encodeMap, newMap, SplitMode, type WorldMap } from "@eightway/engine-shared";
import { GENERATORS } from "../apps/web/src/world/generators.ts";

const ROOT = resolve(import.meta.dir, "..");
const MAPS = join(ROOT, "apps/web/public/maps");

class UsageError extends Error {}

const HELP = `eightway map tool

Maps live in apps/web/public/maps/<name>.ewmap and are served at /?map=<name>.
Units are metres. x runs east, z runs south, y is up; (0, 0) is the north-west corner.

  bun run map list                      the maps there are
  bun run map info <map>                size, heights, spawn
  bun run map new <map> <x>x<z> [h]     a flat map, e.g. "new valley 256x192 2"
  bun run map generate <name>|all       rebuild a map made by code (${Object.keys(GENERATORS).join(", ")})

<map> is a map name, or a path to a .ewmap file.`;

const COMMANDS: Record<string, (args: string[]) => void> = {
  help() {
    console.log(HELP);
  },

  list() {
    const files = existsSync(MAPS) ? readdirSync(MAPS).filter((f) => f.endsWith(".ewmap")) : [];
    if (!files.length) return console.log("No maps yet. Make one with: bun run map new <name> 128x128");
    for (const f of files.sort()) {
      const m = read(join(MAPS, f));
      console.log(`${basename(f, ".ewmap").padEnd(16)} ${size(m)}  ${m.info.description ?? ""}`);
    }
  },

  info([name]) {
    const path = mapPath(name);
    const m = read(path);
    const t = m.terrain;
    const range = t.heightRange();
    const forced = t.splitModes.reduce((n, mode) => n + (mode === SplitMode.Auto ? 0 : 1), 0);
    console.log(
      [
        `${m.info.name}: ${m.info.description ?? "(no description)"}`,
        `file        ${rel(path)} (${(statSync(path).size / 1024).toFixed(1)} KB)`,
        `size        ${size(m)} (${t.width} x ${t.depth} terrain cells, corners every ${t.spacing} m)`,
        `heights     ${range.min.toFixed(2)} to ${range.max.toFixed(2)} m`,
        `spawn       ${m.info.spawn ? `x ${m.info.spawn.x}, z ${m.info.spawn.z}, yaw ${m.info.spawn.yaw ?? 0}` : "(none: the middle)"}`,
        `splits      ${forced ? `${forced} cells forced, the rest automatic` : "all automatic"}`,
      ].join("\n"),
    );
  },

  new([name, dims, height = "0"]) {
    const path = mapPath(name, false);
    if (existsSync(path)) throw new UsageError(`${rel(path)} already exists`);
    const match = /^(\d+)x(\d+)$/.exec(dims ?? "");
    if (!match) throw new UsageError('Give the size in metres as <x>x<z>, e.g. "new valley 256x192"');
    const h = Number(height);
    if (!Number.isFinite(h)) throw new UsageError(`Height must be a number of metres, got "${height}"`);
    const m = newMap(basename(path, ".ewmap"), Number(match[1]), Number(match[2]), h);
    write(path, m);
    console.log(`Made ${rel(path)}: ${size(m)}, flat at ${h} m. View it at /?map=${m.info.name}`);
  },

  generate([name]) {
    const names = name === "all" ? Object.keys(GENERATORS) : [name];
    for (const n of names) {
      const make = GENERATORS[n];
      if (!make) throw new UsageError(`No generator called "${n}". There are: ${Object.keys(GENERATORS).join(", ")}`);
      const path = mapPath(n, false);
      write(path, make());
      console.log(`Wrote ${rel(path)}`);
    }
  },
};

function mapPath(name: string | undefined, mustExist = true) {
  if (!name) throw new UsageError("Which map? Give a name, e.g. gallery");
  let path: string;
  if (name.endsWith(".ewmap")) path = resolve(name);
  else if (/^[a-z0-9-]+$/.test(name)) path = join(MAPS, `${name}.ewmap`);
  else throw new UsageError(`Map names are lower-case letters, digits and dashes, got "${name}"`);
  if (mustExist && !existsSync(path)) throw new UsageError(`No map at ${rel(path)}. See: bun run map list`);
  return path;
}

function read(path: string): WorldMap {
  return decodeMap(new Uint8Array(readFileSync(path)));
}

function write(path: string, m: WorldMap) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, encodeMap(m));
}

const size = (m: WorldMap) => `${m.terrain.sizeX} x ${m.terrain.sizeZ} m`;
const rel = (p: string) => (p.startsWith(ROOT) ? p.slice(ROOT.length + 1) : p);

const [command = "help", ...args] = process.argv.slice(2);
try {
  const run = COMMANDS[command];
  if (!run) throw new UsageError(`Unknown command "${command}". See: bun run map help`);
  run(args);
} catch (e) {
  if (!(e instanceof UsageError)) throw e;
  console.error(e.message);
  process.exit(1);
}
