// The map tool. Run `bun run map help` for commands.
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import {
  applyEdit,
  decodeMap,
  EDITS,
  type Edit,
  EditError,
  type EditName,
  encodeMap,
  HEIGHT_UNIT,
  heightToUnits,
  newMap,
  parseEdit,
  SplitMode,
  type Terrain,
  WALKABLE_SLOPE,
  type WorldMap,
  walkRoute,
} from "@eightway/engine-shared";
import { spawnSync } from "bun";
import { decode as decodePng, encode as encodePng } from "fast-png";
import { GENERATORS } from "../apps/web/src/world/generators.ts";
import { renderMap } from "./map-render.ts";

const ROOT = resolve(import.meta.dir, "..");
const MAPS = join(ROOT, "apps/web/public/maps");
const HISTORY = join(ROOT, ".map-history");
const SHOTS = join(ROOT, "shots/maps");
const KEEP_HISTORY = 30;

class UsageError extends Error {}

const SLOPE_DEG = Math.round((Math.atan(WALKABLE_SLOPE) * 180) / Math.PI);

const HELP = `eightway map tool

Maps are files in apps/web/public/maps: <name>.ewmap, plus <name>.changes.txt, every
command that changed it. View one in the game at /?map=<name> (bun run dev, then
http://localhost:5173/?map=<name>), or on the dev site after you push.

Units are metres. x runs east, z runs south, y is up; (0, 0) is the north-west corner.
The ground is a grid of corners 1 m apart; heights are kept to 1/64 m.

What players can climb: slopes up to ${SLOPE_DEG}° (${WALKABLE_SLOPE} m of rise per metre). Every rise
in the ground is spread across at least one 1 m cell, so to make a bank or cliff players
can't climb, it must rise more than ${WALKABLE_SLOPE} m between neighbouring corners. Players fall
down anything steeper than they could climb. Jumps don't help on slopes.

Look
  list                              every map
  info <map>                        size, heights, spawn, last changes
  render <map> [--area x0,z0,x1,z1] [--scale px/m] [--contour m] [--grid m] [--out file.png]
                                    top-down picture: shaded relief, contours, grid in metres;
                                    --area draws just part of the map, larger
  shot <map> [--view name:x,y,z,yaw,pitch[?url-params]]...
                                    screenshots in the game (starts a dev server if needed):
                                    by default from the spawn and from above; with --view, just
                                    those. Add ?fog=0 or ?grid=1 to a view to change those.
  heights <map> <x> <z> [radius] [step]
                                    the heights around a point, as numbers
  walk <map> <x,z> <x,z>...         walk from the first point through the others, as a player
                                    would, and say whether they get there

Change
  new <map> <x>x<z> [height] [--force]
                                    a flat map, e.g. "new valley 256x192 2"; --force replaces one
  edit <map> <edit> key=value...    one edit, e.g. "edit valley raise x=40 z=60 radius=10 amount=4"
  batch <map> <file | ->            many edits from a file (or stdin), one per line, as above
                                    without "edit <map>"; # starts a comment. All or nothing.
  undo <map>                        put back the last change made with this tool on this machine
  set <map> key=value...            description="..." or spawn=x,z[,yaw in degrees]
  generate <name> | all             rebuild a map made by code (${Object.keys(GENERATORS).join(", ")})
  export <map> <file.png>           heights as a 16-bit greyscale PNG, one pixel per corner
  import <map> <file.png> [--range low,high]
                                    heights from a PNG; makes the map if it doesn't exist. A
                                    16-bit PNG from export needs no range; others map black
                                    to low and white to high, in metres.

Edits (help <edit> for details)
${Object.entries(EDITS)
  .map(([name, spec]) => `  ${name.padEnd(9)} ${spec.help}`)
  .join("\n")}

A good loop: new, then edit or batch, then render and look at the picture, then shot to
see it as a player would. <map> is a map name or a path to a .ewmap file.`;

const COMMANDS: Record<string, (args: string[]) => void> = {
  help([topic]) {
    if (!topic) return console.log(HELP);
    const spec = EDITS[topic as EditName];
    if (!spec) throw new UsageError(`No help for "${topic}". Try: bun run map help`);
    console.log(`${topic}: ${spec.help}\n\n  bun run map edit <map> ${spec.example}\n`);
    for (const p of spec.params) {
      const words = typeof p.type === "string" ? "" : ` (${p.type.join(" | ")})`;
      console.log(`  ${(p.required ? p.name : `[${p.name}]`).padEnd(10)} ${p.help}${words}`);
    }
  },

  list() {
    const files = existsSync(MAPS) ? readdirSync(MAPS).filter((f) => f.endsWith(".ewmap")) : [];
    if (!files.length) return console.log("No maps yet. Make one with: bun run map new <name> 128x128");
    for (const f of files.sort()) {
      const m = read(join(MAPS, f));
      console.log(`${basename(f, ".ewmap").padEnd(16)} ${size(m).padEnd(14)} ${m.info.description ?? ""}`);
    }
  },

  info([name]) {
    const path = mapPath(name);
    const m = read(path);
    const t = m.terrain;
    const range = t.heightRange();
    const forced = t.splitModes.reduce((n, mode) => n + (mode === SplitMode.Auto ? 0 : 1), 0);
    const sp = m.info.spawn;
    const log = readLog(path).slice(-5);
    console.log(
      [
        `${m.info.name}: ${m.info.description ?? "(no description)"}`,
        `file      ${rel(path)} (${(statSync(path).size / 1024).toFixed(1)} KB)`,
        `size      ${size(m)}: x 0 to ${t.sizeX}, z 0 to ${t.sizeZ} (corners every ${t.spacing} m)`,
        `heights   ${range.min.toFixed(2)} to ${range.max.toFixed(2)} m`,
        `spawn     ${sp ? `x ${sp.x}, z ${sp.z}, facing ${deg(sp.yaw ?? 0)}° (0 = north, 90 = west)` : "(none: the middle)"}`,
        `splits    ${forced ? `${forced} cells forced, the rest automatic` : "all automatic"}`,
        `view      /?map=${m.info.name}`,
        ...(log.length ? ["last changes", ...log.map((l) => `  ${l}`)] : []),
      ].join("\n"),
    );
  },

  new(args) {
    const force = args.includes("--force");
    const [name, dims, height = "0"] = args.filter((a) => a !== "--force");
    const path = mapPath(name, false);
    if (existsSync(path) && !force) {
      throw new UsageError(
        `${rel(path)} already exists. Pick another name, edit it, or add --force to start it again.`,
      );
    }
    const match = /^(\d+)x(\d+)$/.exec(dims ?? "");
    if (!match) throw new UsageError('Give the size in metres as <x>x<z>, e.g. "new valley 256x192"');
    const [sx, sz] = [Number(match[1]), Number(match[2])];
    if (sx < 8 || sz < 8 || sx > 4096 || sz > 4096) throw new UsageError("Maps are 8 to 4096 m on each side");
    const h = number(height, "height");
    const m = newMap(basename(path, ".ewmap"), sx, sz, h);
    save(path, m, `new ${sx}x${sz} ${h}`, { fresh: true }); // a replaced map can still be undone
    console.log(`Made ${rel(path)}: ${size(m)}, flat at ${h} m.`);
  },

  generate([name]) {
    if (!name) throw new UsageError(`Which? ${Object.keys(GENERATORS).join(", ")} or all`);
    const names = name === "all" ? Object.keys(GENERATORS) : [name];
    for (const n of names) {
      const make = GENERATORS[n];
      if (!make) throw new UsageError(`No generator called "${n}". There are: ${Object.keys(GENERATORS).join(", ")}`);
      const path = mapPath(n, false);
      save(path, make(), `generate ${n} (made by code in apps/web/src/world)`, { fresh: true });
      console.log(`Wrote ${rel(path)}`);
    }
  },

  edit([name, op, ...pairs]) {
    const path = mapPath(name);
    if (!op)
      throw new UsageError("Which edit? e.g. edit <map> raise x=40 z=60 radius=10 amount=4. See: bun run map help");
    const m = read(path);
    const e = toEdit([op, ...pairs]);
    const report = apply(m, e);
    if (!report) return console.log(`Nothing changed. ${nothingHint(m, e)}`);
    save(path, m, formatEdit(e));
    console.log(report);
  },

  batch([name, file]) {
    const path = mapPath(name);
    if (!file) throw new UsageError("Give a file of edits, or - to read them from stdin");
    const text = file === "-" ? readFileSync(0, "utf8") : readFileSync(resolve(file), "utf8");
    const m = read(path);
    const lines: string[] = [];
    let changed = 0;
    text.split("\n").forEach((raw, n) => {
      // Lines copied from a .changes.txt start with a time; skip it so they can be replayed.
      const line = raw
        .replace(/#.*/, "")
        .replace(/^\d{4}-\d\d-\d\dT\S+\s+/, "")
        .trim();
      if (!line) return;
      try {
        const e = line.startsWith("{") ? parseEdit(JSON.parse(line)) : toEdit(tokens(line));
        if (apply(m, e)) changed++;
        lines.push(formatEdit(e));
      } catch (err) {
        throw new UsageError(`Line ${n + 1}: ${(err as Error).message}\n  ${raw.trim()}\nNothing was saved.`);
      }
    });
    if (!changed) return console.log(`${lines.length} edits, nothing changed.`);
    save(path, m, lines);
    const r = m.terrain.heightRange();
    console.log(`${lines.length} edits (${changed} changed the ground). Heights now ${fmt(r.min)} to ${fmt(r.max)} m.`);
  },

  undo([name]) {
    const path = mapPath(name);
    const dir = join(HISTORY, basename(path, ".ewmap"));
    const last = snapshots(dir).pop();
    if (last === undefined) {
      throw new UsageError("Nothing to undo on this machine. To go back further, use git: git checkout -- <file>");
    }
    const undone = readLog(path).slice(readLog(join(dir, `${last}.log`)).length);
    copyFileSync(join(dir, `${last}.ewmap`), path);
    copyFileSync(join(dir, `${last}.log`), logPath(path));
    rmSync(join(dir, `${last}.ewmap`));
    rmSync(join(dir, `${last}.log`));
    console.log(`Undid:\n${undone.map((l) => `  ${l}`).join("\n") || "  (a change with no log line)"}`);
  },

  set([name, ...pairs]) {
    const path = mapPath(name);
    const m = read(path);
    if (!pairs.length) throw new UsageError('Set what? description="..." or spawn=x,z[,yaw]');
    for (const pair of pairs) {
      const [key, value] = splitPair(pair);
      if (key === "description") m.info.description = value;
      else if (key === "spawn") {
        const [x, z, yaw = "0"] = value.split(",");
        const sx = number(x, "spawn x");
        const sz = number(z, "spawn z");
        if (!m.terrain.contains(sx, sz)) throw new UsageError(`spawn ${sx},${sz} is off the map (${size(m)})`);
        m.info.spawn = { x: sx, z: sz, yaw: (number(yaw, "spawn yaw") * Math.PI) / 180 };
      } else throw new UsageError(`Can't set "${key}". You can set description and spawn.`);
    }
    save(path, m, `set ${pairs.map(quotePair).join(" ")}`);
    console.log(`Set ${pairs.map((p) => splitPair(p)[0]).join(", ")}.`);
  },

  render([name, ...rest]) {
    const path = mapPath(name);
    const m = read(path);
    const out = resolve(flag(rest, "--out") ?? join(SHOTS, `${m.info.name}.png`));
    const scale = flag(rest, "--scale");
    const contour = flag(rest, "--contour");
    const grid = flag(rest, "--grid");
    const areaFlag = flag(rest, "--area");
    let area: [number, number, number, number] | undefined;
    if (areaFlag) {
      const v = areaFlag.split(",").map((n) => number(n, "--area"));
      if (v.length !== 4 || v[2] <= v[0] || v[3] <= v[1])
        throw new UsageError("--area is x0,z0,x1,z1 with x1 > x0 and z1 > z0");
      area = [v[0], v[1], v[2], v[3]];
    }
    const r = renderMap(m, {
      area,
      scale: scale ? number(scale, "--scale") : undefined,
      contour: contour ? number(contour, "--contour") : undefined,
      grid: grid ? number(grid, "--grid") : undefined,
    });
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, r.png);
    const range = m.terrain.heightRange();
    console.log(
      [
        `Wrote ${rel(out)}`,
        `  x ${r.area[0]} to ${r.area[2]}, z ${r.area[1]} to ${r.area[3]}; north is up; ${r.scale} px per metre, starting ${r.margin} px in from the top and left`,
        `  numbers along the top are x (metres east), down the left are z (metres south); grid every ${r.grid} m`,
        `  contours every ${r.contour} m (darker every ${r.contour * 5} m); dark green is low (${fmt(range.min)} m), pale is high (${fmt(range.max)} m)`,
        "  lit from the north-west; the red dot is the spawn, its tick the way players face",
      ].join("\n"),
    );
  },

  shot([name, ...rest]) {
    const path = mapPath(name);
    const m = read(path);
    const t = m.terrain;
    const views: string[] = [];
    rest.forEach((a, i) => {
      if (a === "--view") views.push(rest[i + 1]);
    });
    if (!views.length) {
      const sp = m.info.spawn ?? { x: t.sizeX / 2, z: t.sizeZ / 2 };
      const ground = t.heightAt(sp.x, sp.z);
      const top = t.heightRange().max;
      views.push(
        `spawn:${sp.x},${fmt(ground + 6)},${sp.z},${deg(sp.yaw ?? 0)},-15`,
        `overview:${t.sizeX / 2},${fmt(top + t.sizeZ * 0.45)},${fmt(t.sizeZ * 1.1)},0,-40?fog=0`,
      );
    }
    const out = join(SHOTS, m.info.name);
    const url = flag(rest, "--url");
    const args = ["bun", join(ROOT, "scripts/shot.ts"), "--map", m.info.name, "--out", out];
    if (url) args.push("--url", url);
    for (const v of views) {
      if (!/^[\w-]+:-?[\d.]+(,-?[\d.]+){4}(\?.*)?$/.test(v ?? "")) {
        throw new UsageError(`A view is name:x,y,z,yaw,pitch, e.g. "top:96,120,96,0,-89?fog=0", got "${v ?? ""}"`);
      }
      args.push("--view", v);
    }
    const r = spawnSync(args, { stdout: "inherit", stderr: "inherit" });
    if (r.exitCode !== 0) process.exit(r.exitCode ?? 1);
    console.log("Views are name:x,y,z,yaw,pitch: the camera's position in metres, yaw and pitch in degrees");
    console.log("(yaw 0 looks north, 90 west, 180 south, -90 east; pitch -90 looks straight down).");
  },

  heights([name, x, z, radius = "8", step = "1"]) {
    const m = read(mapPath(name));
    const cx = number(x, "x");
    const cz = number(z, "z");
    const r = number(radius, "radius");
    const s = number(step, "step");
    if (r / s > 20) throw new UsageError("That's too many numbers to read; use a bigger step or a smaller radius");
    const xs: number[] = [];
    for (let v = cx - r; v <= cx + r + 1e-9; v += s) xs.push(v);
    console.log(`Ground height in metres around x ${cx}, z ${cz}; columns are x, rows are z, - is off the map\n`);
    console.log(`${"z \\ x".padStart(7)} ${xs.map((v) => fmtCoord(v).padStart(6)).join(" ")}`);
    for (let v = cz - r; v <= cz + r + 1e-9; v += s) {
      const row = xs.map((u) => {
        const h = m.terrain.heightAt(u, v);
        return (Number.isNaN(h) ? "-" : h.toFixed(1)).padStart(6);
      });
      console.log(`${fmtCoord(v).padStart(7)} ${row.join(" ")}`);
    }
  },

  walk([name, ...points]) {
    const m = read(mapPath(name));
    if (points.length < 2)
      throw new UsageError("Give a start and at least one more point, e.g. walk valley 246,119 160,130");
    const [from, ...rest] = points.map((p) => {
      const [x, z] = p.split(",").map((v) => number(v, "a point's x and z"));
      return { x, z };
    });
    const r = walkRoute({ terrain: m.terrain }, from, rest);
    const where = `ended at x ${fmt(r.end.x)}, z ${fmt(r.end.z)}, ${fmt(r.end.y)} m up, after ${r.seconds.toFixed(1)} s`;
    if (r.ok)
      console.log(
        `Walkable: reached all ${rest.length} points; ${where}. Ground ran from ${fmt(r.low)} to ${fmt(r.high)} m.`,
      );
    else {
      console.log(`Not walkable: reached ${r.reached} of ${rest.length} points. ${r.problem ?? ""}`);
      if (r.seconds) console.log(`  ${where}`);
      process.exitCode = 1;
    }
  },

  export([name, file]) {
    const m = read(mapPath(name));
    if (!file?.endsWith(".png")) throw new UsageError("Give a .png file to write");
    const t = m.terrain;
    const data = new Uint16Array(t.heights.length);
    for (let i = 0; i < data.length; i++) data[i] = t.heights[i] + 32768;
    writeFileSync(resolve(file), encodePng({ width: t.width + 1, height: t.depth + 1, data, channels: 1, depth: 16 }));
    console.log(
      `Wrote ${file}: ${t.width + 1} x ${t.depth + 1} pixels, one per corner. Grey value = height x 64 + 32768 (so 32768 is 0 m).`,
    );
  },

  import([name, file, ...rest]) {
    const path = mapPath(name, false);
    if (!file) throw new UsageError("Give a .png file to read");
    const png = decodePng(readFileSync(resolve(file)));
    const range = flag(rest, "--range");
    if (png.depth !== 16 && !range) {
      throw new UsageError("This PNG isn't 16-bit, so give the heights black and white stand for: --range low,high");
    }
    const [lo, hi] = range ? range.split(",").map((v) => number(v, "--range")) : [0, 0];
    const exists = existsSync(path);
    const m = exists ? read(path) : newMap(basename(path, ".ewmap"), png.width - 1, png.height - 1);
    const t: Terrain = m.terrain;
    if (png.width !== t.width + 1 || png.height !== t.depth + 1) {
      throw new UsageError(
        `The PNG is ${png.width} x ${png.height} pixels; this map needs ${t.width + 1} x ${t.depth + 1} (one per corner)`,
      );
    }
    const max = 2 ** png.depth - 1;
    for (let i = 0; i < t.heights.length; i++) {
      const v = png.data[i * png.channels]; // the first channel: grey, or red
      t.heights[i] = range ? heightToUnits(lo + ((hi - lo) * v) / max) : v - 32768;
    }
    t.updateSplits();
    save(path, m, `import ${basename(file)}${range ? ` --range ${range}` : ""}`, { fresh: !exists });
    const r = t.heightRange();
    console.log(
      `${exists ? "Replaced the heights of" : "Made"} ${rel(path)}: heights ${fmt(r.min)} to ${fmt(r.max)} m.`,
    );
  },
};

/** Apply an edit; a line saying what changed, or null if nothing did. */
function apply(m: WorldMap, e: Edit): string | null {
  const record = applyEdit(m.terrain, e);
  if (!record) return null;
  if (record.splitModes) {
    const s = record.splitModes;
    return `${e.op}: set ${(s.cx1 - s.cx0) * (s.cz1 - s.cz0)} cells' splits around x ${s.cx0}-${s.cx1}, z ${s.cz0}-${s.cz1}`;
  }
  const t = m.terrain;
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  let n = 0;
  let i = 0;
  for (let iz = record.iz0; iz <= record.iz1; iz++) {
    for (let ix = record.ix0; ix <= record.ix1; ix++, i++) {
      const units = t.heights[iz * (t.width + 1) + ix];
      if (units !== record.heights[i]) n++;
      lo = Math.min(lo, units * HEIGHT_UNIT);
      hi = Math.max(hi, units * HEIGHT_UNIT);
    }
  }
  const s = t.spacing;
  return `${e.op}: changed ${n} corners in x ${record.ix0 * s}-${record.ix1 * s}, z ${record.iz0 * s}-${record.iz1 * s}; ground there is now ${fmt(lo)} to ${fmt(hi)} m`;
}

function nothingHint(m: WorldMap, e: Edit) {
  const t = m.terrain;
  const points = "x" in e ? [[e.x, e.z]] : [];
  const off = points.some(([x, z]) => !t.contains(x, z));
  return off
    ? `(${points[0].join(", ")}) is off the map, which runs x 0 to ${t.sizeX} and z 0 to ${t.sizeZ}.`
    : "The ground there is already like that.";
}

/** ["raise", "x=1", ...] → a checked edit. */
function toEdit(parts: string[]): Edit {
  const [op, ...pairs] = parts;
  const raw: Record<string, unknown> = { op };
  for (const pair of pairs) {
    const [k, v] = splitPair(pair);
    raw[k] = v;
  }
  try {
    return parseEdit(raw);
  } catch (e) {
    if (e instanceof EditError) throw new UsageError(e.message);
    throw e;
  }
}

/** An edit as the line you'd type to make it, keys in a fixed order. */
function formatEdit(e: Edit): string {
  const spec = EDITS[e.op];
  const rec = e as unknown as Record<string, unknown>;
  const value = (v: unknown) =>
    Array.isArray(v) ? v.map((x) => (Array.isArray(x) ? x.join(",") : String(x))).join("/") : String(v);
  const pairs = spec.params.filter((p) => rec[p.name] !== undefined).map((p) => `${p.name}=${value(rec[p.name])}`);
  return [e.op, ...pairs].join(" ");
}

function splitPair(pair: string): [string, string] {
  const i = pair.indexOf("=");
  if (i < 1) throw new UsageError(`Expected key=value, got "${pair}"`);
  return [pair.slice(0, i), pair.slice(i + 1).replace(/^"(.*)"$/, "$1")];
}

const quotePair = (pair: string) => {
  const [k, v] = splitPair(pair);
  return /[\s"]/.test(v) ? `${k}=${JSON.stringify(v)}` : `${k}=${v}`;
};

/** Split a line on spaces, keeping "quoted values" together. */
function tokens(line: string): string[] {
  return [...line.matchAll(/(?:[^\s"]+|"[^"]*")+/g)].map((m) => m[0]);
}

function mapPath(name: string | undefined, mustExist = true) {
  if (!name) throw new UsageError("Which map? Give a name, e.g. gallery. See: bun run map list");
  let path: string;
  if (name.endsWith(".ewmap")) path = resolve(name);
  else if (/^[a-z0-9-]+$/.test(name)) path = join(MAPS, `${name}.ewmap`);
  else throw new UsageError(`Map names are lower-case letters, digits and dashes, got "${name}"`);
  if (mustExist && !existsSync(path)) throw new UsageError(`No map called ${name}. See: bun run map list`);
  return path;
}

const logPath = (path: string) => path.replace(/\.ewmap$/, ".changes.txt");

function readLog(path: string): string[] {
  const p = path.endsWith(".ewmap") ? logPath(path) : path;
  return existsSync(p) ? readFileSync(p, "utf8").split("\n").filter(Boolean) : [];
}

function read(path: string): WorldMap {
  return decodeMap(new Uint8Array(readFileSync(path)));
}

/**
 * Write a map and add what was done to its log. The version it replaces goes into
 * .map-history (not committed) for undo. `fresh` starts a new log.
 */
function save(path: string, m: WorldMap, done: string | string[], { fresh = false } = {}) {
  mkdirSync(dirname(path), { recursive: true });
  if (existsSync(path)) {
    const dir = join(HISTORY, basename(path, ".ewmap"));
    mkdirSync(dir, { recursive: true });
    const all = snapshots(dir);
    const n = (all.at(-1) ?? 0) + 1;
    copyFileSync(path, join(dir, `${n}.ewmap`));
    writeFileSync(
      join(dir, `${n}.log`),
      readLog(path)
        .map((l) => `${l}\n`)
        .join(""),
    );
    for (const old of all.slice(0, Math.max(0, all.length + 1 - KEEP_HISTORY))) {
      rmSync(join(dir, `${old}.ewmap`));
      rmSync(join(dir, `${old}.log`), { force: true });
    }
  }
  writeFileSync(path, encodeMap(m));
  const stamp = new Date().toISOString().slice(0, 19);
  const lines = (Array.isArray(done) ? done : [done]).map((l) => `${stamp} ${l}\n`).join("");
  if (fresh) writeFileSync(logPath(path), lines);
  else appendFileSync(logPath(path), lines);
}

function snapshots(dir: string): number[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".ewmap"))
    .map((f) => Number(basename(f, ".ewmap")))
    .sort((a, b) => a - b);
}

function flag(args: string[], name: string) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

function number(v: string | undefined, what: string) {
  const n = Number(v);
  if (v === undefined || v === "" || !Number.isFinite(n))
    throw new UsageError(`${what} must be a number, got "${v ?? ""}"`);
  return n;
}

const size = (m: WorldMap) => `${m.terrain.sizeX} x ${m.terrain.sizeZ} m`;
const rel = (p: string) => (p.startsWith(ROOT) ? p.slice(ROOT.length + 1) : p);
const fmt = (h: number) => (Math.round(h * 100) / 100).toString();
const fmtCoord = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
const deg = (r: number) => Math.round((r * 180) / Math.PI);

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
