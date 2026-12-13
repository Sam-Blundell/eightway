// Terrain edits: the brushes the map tool and the editor share. An edit is a small plain
// object, e.g. { op: "raise", x: 40, z: 60, radius: 8, amount: 3 }, so it can be typed on
// a command line, logged, sent over the network or written by an agent. parseEdit()
// checks one; applyEdit() makes it and returns what's needed to undo it.
//
// Units are metres. x runs east, z runs south. Brushes work on terrain corners: a corner
// is changed by its weight, 1 at the brush's centre fading to 0 at its edge (see falloff).
import { clamp01, smoothstep, valueNoise } from "./shapes.ts";
import { heightToUnits, SplitMode, type Terrain } from "./terrain.ts";

type Shape = "circle" | "box";
type Falloff = "smooth" | "linear" | "none";

interface Brush {
  /** Centre, metres. */
  x: number;
  z: number;
  /** Half-width of the brush, metres. */
  radius: number;
  /** Half-depth along z for a box brush, metres. Defaults to radius. */
  radiusZ?: number;
  shape?: Shape;
  falloff?: Falloff;
  /** Round changed heights to a multiple of this, metres. */
  snap?: number;
}

export type Edit =
  | ({ op: "raise" | "lower"; amount: number } & Brush)
  | ({ op: "flatten"; height?: number } & Brush)
  | ({ op: "smooth"; strength?: number } & Brush)
  | ({ op: "roughen"; amount: number; scale?: number; seed?: number } & Brush)
  | {
      op: "ramp";
      x1: number;
      z1: number;
      x2: number;
      z2: number;
      width?: number;
      edge?: number;
      h1?: number;
      h2?: number;
      snap?: number;
    }
  | { op: "split"; x: number; z: number; radius?: number; mode: "auto" | "nwse" | "nesw" };

export type EditName = Edit["op"];

interface Param {
  name: string;
  /** Numbers, or one of a fixed set of words. */
  type: "number" | readonly string[];
  required?: boolean;
  help: string;
}

interface EditSpec {
  help: string;
  example: string;
  params: Param[];
}

const BRUSH: Param[] = [
  { name: "x", type: "number", required: true, help: "centre, metres east" },
  { name: "z", type: "number", required: true, help: "centre, metres south" },
  { name: "radius", type: "number", required: true, help: "half-width, metres" },
  { name: "radiusZ", type: "number", help: "half-depth of a box, metres (default: radius)" },
  { name: "shape", type: ["circle", "box"], help: "circle (default) or box" },
  {
    name: "falloff",
    type: ["smooth", "linear", "none"],
    help: "how the edge fades: smooth (default), linear, or none for a hard edge",
  },
  { name: "snap", type: "number", help: "round changed heights to a multiple of this, metres" },
];

/** Every edit, its parameters and an example. The map tool's help is made from this. */
export const EDITS: Record<EditName, EditSpec> = {
  raise: {
    help: "Raise the ground by up to `amount` metres; the full amount at the centre",
    example: "raise x=40 z=60 radius=10 amount=4",
    params: [...BRUSH, { name: "amount", type: "number", required: true, help: "metres up" }],
  },
  lower: {
    help: "Lower the ground by up to `amount` metres",
    example: "lower x=40 z=60 radius=6 amount=2",
    params: [...BRUSH, { name: "amount", type: "number", required: true, help: "metres down" }],
  },
  flatten: {
    help: "Pull the ground towards one height: a plateau, a pit floor, a building site",
    example: "flatten x=40 z=60 radius=8 height=3 falloff=none",
    params: [...BRUSH, { name: "height", type: "number", help: "metres (default: the ground at the centre)" }],
  },
  smooth: {
    help: "Soften bumps and sharp edges by averaging each corner with its neighbours",
    example: "smooth x=40 z=60 radius=12 strength=1",
    params: [...BRUSH, { name: "strength", type: "number", help: "0 to 1 per use (default 0.5); repeat for more" }],
  },
  roughen: {
    help: "Add random bumps: rocky, broken ground",
    example: "roughen x=40 z=60 radius=15 amount=1.5 scale=4",
    params: [
      ...BRUSH,
      { name: "amount", type: "number", required: true, help: "bumps go up and down by up to this, metres" },
      { name: "scale", type: "number", help: "metres between bumps (default 4)" },
      { name: "seed", type: "number", help: "a different seed gives different bumps (default 1)" },
    ],
  },
  ramp: {
    help: "A straight strip from (x1, z1) to (x2, z2) sloping evenly from h1 to h2: paths, roads, ramps, riverbeds",
    example: "ramp x1=10 z1=50 x2=60 z2=20 width=4 h1=0 h2=6",
    params: [
      { name: "x1", type: "number", required: true, help: "start, metres east" },
      { name: "z1", type: "number", required: true, help: "start, metres south" },
      { name: "x2", type: "number", required: true, help: "end, metres east" },
      { name: "z2", type: "number", required: true, help: "end, metres south" },
      { name: "width", type: "number", help: "width of the flat strip, metres (default 4)" },
      { name: "edge", type: "number", help: "metres either side to blend into the ground (default 2)" },
      { name: "h1", type: "number", help: "height at the start, metres (default: the ground there)" },
      { name: "h2", type: "number", help: "height at the end, metres (default: the ground there)" },
      { name: "snap", type: "number", help: "round changed heights to a multiple of this, metres" },
    ],
  },
  split: {
    help: "Choose which diagonal terrain cells split along. Normally automatic; force one only to fix a crease",
    example: "split x=40.5 z=60.5 mode=nesw",
    params: [
      { name: "x", type: "number", required: true, help: "metres east" },
      { name: "z", type: "number", required: true, help: "metres south" },
      { name: "radius", type: "number", help: "every cell whose centre is within this, metres (default: one cell)" },
      { name: "mode", type: ["auto", "nwse", "nesw"], required: true, help: "auto, nwse or nesw" },
    ],
  },
};

export class EditError extends Error {}

/** The largest brush or amount, in metres: far bigger than any map, small enough to catch typos. */
const LIMIT = 10_000;

/**
 * Check an edit from outside (a command line, a file, the network) and return it typed.
 * Numbers may arrive as strings. Throws EditError saying what's wrong and what would work.
 */
export function parseEdit(raw: Record<string, unknown>): Edit {
  const name = String(raw.op ?? "");
  const spec = EDITS[name as EditName];
  if (!spec) throw new EditError(`Unknown edit "${name}". Edits: ${Object.keys(EDITS).join(", ")}`);
  const out: Record<string, unknown> = { op: name };
  for (const key of Object.keys(raw)) {
    if (key !== "op" && !spec.params.some((p) => p.name === key)) {
      throw new EditError(`${name} has no "${key}". It takes: ${spec.params.map((p) => p.name).join(", ")}`);
    }
  }
  for (const p of spec.params) {
    const v = raw[p.name];
    if (v === undefined || v === "") {
      if (p.required) throw new EditError(`${name} needs ${p.name} (${p.help}). Example: ${spec.example}`);
      continue;
    }
    if (p.type === "number") {
      const n = typeof v === "number" ? v : Number(v);
      if (!Number.isFinite(n) || Math.abs(n) > LIMIT) {
        throw new EditError(`${name}: ${p.name} must be a number of metres, got "${v}"`);
      }
      out[p.name] = n;
    } else {
      if (!p.type.includes(String(v)))
        throw new EditError(`${name}: ${p.name} must be one of ${p.type.join(", ")}, got "${v}"`);
      out[p.name] = String(v);
    }
  }
  for (const k of ["radius", "radiusZ", "width", "scale", "snap"]) {
    if (k in out && !((out[k] as number) > 0)) throw new EditError(`${name}: ${k} must be more than 0`);
  }
  for (const k of ["strength"]) {
    if (k in out && !((out[k] as number) >= 0 && (out[k] as number) <= 1))
      throw new EditError(`${name}: ${k} must be 0 to 1`);
  }
  if ("edge" in out && !((out.edge as number) >= 0)) throw new EditError(`${name}: edge can't be negative`);
  return out as unknown as Edit;
}

/** Enough to put back what an edit changed: the corners and split modes it touched. */
export interface EditRecord {
  /** Corners [ix0, ix1] x [iz0, iz1], inclusive. Empty when ix1 < ix0. */
  ix0: number;
  iz0: number;
  ix1: number;
  iz1: number;
  heights: Int16Array;
  splitModes?: { cx0: number; cz0: number; cx1: number; cz1: number; modes: Uint8Array };
}

/** Make an edit. Returns a record for revertEdit(), or null when nothing changed. */
export function applyEdit(t: Terrain, e: Edit): EditRecord | null {
  if (e.op === "split") return applySplit(t, e);
  const area = e.op === "ramp" ? rampArea(t, e) : brushArea(t, e);
  const { ix0, iz0, ix1, iz1 } = area;
  if (ix1 < ix0 || iz1 < iz0) return null;
  const record: EditRecord = { ix0, iz0, ix1, iz1, heights: readCorners(t, ix0, iz0, ix1, iz1) };

  // Work out every new height from the old ones before writing any, so a brush never
  // sees its own changes (smooth depends on that).
  const next = new Float64Array(record.heights.length);
  const weights = new Float64Array(record.heights.length);
  const s = t.spacing;
  const centre = e.op === "ramp" ? 0 : t.heightAt(clampTo(e.x, t.sizeX), clampTo(e.z, t.sizeZ));
  const ramp = e.op === "ramp" ? rampLine(t, e) : null;
  let i = 0;
  for (let iz = iz0; iz <= iz1; iz++) {
    for (let ix = ix0; ix <= ix1; ix++, i++) {
      const old = t.corner(ix, iz);
      const x = ix * s;
      const z = iz * s;
      let w: number;
      let h = old;
      if (e.op === "ramp" && ramp) {
        const r = ramp(x, z);
        w = r.weight;
        h = old + (r.height - old) * w;
      } else if (e.op !== "ramp") {
        w = brushWeight(e, x, z);
        switch (e.op) {
          case "raise":
            h = old + e.amount * w;
            break;
          case "lower":
            h = old - e.amount * w;
            break;
          case "flatten":
            h = old + ((e.height ?? centre) - old) * w;
            break;
          case "smooth": {
            let sum = 0;
            for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) sum += t.corner(ix + dx, iz + dz);
            h = old + (sum / 9 - old) * w * (e.strength ?? 0.5);
            break;
          }
          case "roughen": {
            const scale = e.scale ?? 4;
            h = old + e.amount * w * (valueNoise(x / scale, z / scale, e.seed ?? 1) * 2 - 1);
            break;
          }
        }
      } else w = 0;
      if (w > 0 && e.snap) h = Math.round(h / e.snap) * e.snap;
      next[i] = h;
      weights[i] = w;
    }
  }

  let changed = false;
  const row = t.width + 1;
  i = 0;
  for (let iz = iz0; iz <= iz1; iz++) {
    for (let ix = ix0; ix <= ix1; ix++, i++) {
      if (weights[i] <= 0) continue;
      const units = heightToUnits(next[i]);
      if (units !== record.heights[i]) changed = true;
      t.heights[iz * row + ix] = units;
    }
  }
  if (!changed) return null;
  t.updateSplits(ix0 - 2, iz0 - 2, ix1 + 2, iz1 + 2);
  return record;
}

/** Undo an edit. Undo in the reverse order edits were made. */
export function revertEdit(t: Terrain, r: EditRecord) {
  const row = t.width + 1;
  let i = 0;
  for (let iz = r.iz0; iz <= r.iz1; iz++) {
    for (let ix = r.ix0; ix <= r.ix1; ix++, i++) t.heights[iz * row + ix] = r.heights[i];
  }
  const m = r.splitModes;
  if (m) {
    let j = 0;
    for (let cz = m.cz0; cz < m.cz1; cz++) {
      for (let cx = m.cx0; cx < m.cx1; cx++, j++) t.splitModes[cz * t.width + cx] = m.modes[j];
    }
  }
  if (r.ix1 >= r.ix0) t.updateSplits(r.ix0 - 2, r.iz0 - 2, r.ix1 + 2, r.iz1 + 2);
  if (m) t.updateSplits(m.cx0, m.cz0, m.cx1, m.cz1);
}

/** The weight a brush gives the point (x, z): 1 at the centre down to 0 at the edge. */
export function brushWeight(b: Brush, x: number, z: number): number {
  const rx = b.radius;
  const rz = b.radiusZ ?? b.radius;
  const dx = Math.abs(x - b.x) / rx;
  const dz = Math.abs(z - b.z) / rz;
  // 0 at the centre, 1 at the edge.
  const d = (b.shape ?? "circle") === "box" ? Math.max(dx, dz) : Math.sqrt(dx * dx + dz * dz);
  if (d > 1) return 0;
  const falloff = b.falloff ?? "smooth";
  if (falloff === "none") return 1;
  if (falloff === "linear") return 1 - d;
  return smoothstep(1 - d);
}

function brushArea(t: Terrain, b: Brush) {
  const rz = b.radiusZ ?? b.radius;
  return cornerArea(t, b.x - b.radius, b.z - rz, b.x + b.radius, b.z + rz);
}

function rampArea(t: Terrain, r: Extract<Edit, { op: "ramp" }>) {
  const reach = (r.width ?? 4) / 2 + (r.edge ?? 2);
  return cornerArea(
    t,
    Math.min(r.x1, r.x2) - reach,
    Math.min(r.z1, r.z2) - reach,
    Math.max(r.x1, r.x2) + reach,
    Math.max(r.z1, r.z2) + reach,
  );
}

/** For each point: how strongly the ramp applies there and the height it wants. */
function rampLine(t: Terrain, r: Extract<Edit, { op: "ramp" }>) {
  const ground = (x: number, z: number) => t.heightAt(clampTo(x, t.sizeX), clampTo(z, t.sizeZ));
  const h1 = r.h1 ?? ground(r.x1, r.z1);
  const h2 = r.h2 ?? ground(r.x2, r.z2);
  const half = (r.width ?? 4) / 2;
  const edge = r.edge ?? 2;
  const lx = r.x2 - r.x1;
  const lz = r.z2 - r.z1;
  const len2 = lx * lx + lz * lz;
  return (x: number, z: number) => {
    const along = len2 > 0 ? clamp01(((x - r.x1) * lx + (z - r.z1) * lz) / len2) : 0;
    const d = Math.hypot(x - (r.x1 + lx * along), z - (r.z1 + lz * along));
    const weight = d <= half ? 1 : edge > 0 ? smoothstep(1 - (d - half) / edge) : 0;
    return { weight, height: h1 + (h2 - h1) * along };
  };
}

/** Corners whose positions fall in [x0, x1] x [z0, z1] metres, clipped to the terrain. */
function cornerArea(t: Terrain, x0: number, z0: number, x1: number, z1: number) {
  const s = t.spacing;
  return {
    ix0: Math.max(0, Math.ceil(x0 / s)),
    iz0: Math.max(0, Math.ceil(z0 / s)),
    ix1: Math.min(t.width, Math.floor(x1 / s)),
    iz1: Math.min(t.depth, Math.floor(z1 / s)),
  };
}

function readCorners(t: Terrain, ix0: number, iz0: number, ix1: number, iz1: number) {
  const out = new Int16Array(Math.max(0, ix1 - ix0 + 1) * Math.max(0, iz1 - iz0 + 1));
  const row = t.width + 1;
  let i = 0;
  for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) out[i++] = t.heights[iz * row + ix];
  return out;
}

function applySplit(t: Terrain, e: Extract<Edit, { op: "split" }>): EditRecord | null {
  const s = t.spacing;
  const r = e.radius ?? 0;
  // Cells whose centre is within the radius; with no radius, the cell under (x, z).
  const cx0 = Math.max(0, r ? Math.ceil((e.x - r) / s - 0.5) : Math.floor(e.x / s));
  const cz0 = Math.max(0, r ? Math.ceil((e.z - r) / s - 0.5) : Math.floor(e.z / s));
  const cx1 = Math.min(t.width, r ? Math.floor((e.x + r) / s - 0.5) + 1 : Math.floor(e.x / s) + 1);
  const cz1 = Math.min(t.depth, r ? Math.floor((e.z + r) / s - 0.5) + 1 : Math.floor(e.z / s) + 1);
  if (cx1 <= cx0 || cz1 <= cz0) return null;
  const mode = e.mode === "nwse" ? SplitMode.NwSe : e.mode === "nesw" ? SplitMode.NeSw : SplitMode.Auto;
  const modes = new Uint8Array((cx1 - cx0) * (cz1 - cz0));
  let changed = false;
  let j = 0;
  for (let cz = cz0; cz < cz1; cz++) {
    for (let cx = cx0; cx < cx1; cx++, j++) {
      const i = cz * t.width + cx;
      modes[j] = t.splitModes[i];
      const inside = !r || Math.hypot((cx + 0.5) * s - e.x, (cz + 0.5) * s - e.z) <= r;
      if (inside && t.splitModes[i] !== mode) {
        t.splitModes[i] = mode;
        changed = true;
      }
    }
  }
  if (!changed) return null;
  t.updateSplits(cx0, cz0, cx1, cz1);
  return { ix0: 0, iz0: 0, ix1: -1, iz1: -1, heights: new Int16Array(0), splitModes: { cx0, cz0, cx1, cz1, modes } };
}

const clampTo = (v: number, max: number) => Math.min(Math.max(v, 0), max);
