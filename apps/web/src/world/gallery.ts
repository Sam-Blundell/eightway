// A terrain gallery: labelled exhibits showing what heightmap terrain on a 2 m grid
// can do, and where it breaks down. A dev map, not part of the game.
import { Terrain } from "@eightway/engine-shared";

export interface Exhibit {
  x: number; // centre, metres
  z: number;
  title: string;
  body: string;
  /** Height added at a corner, given its offset from the centre in metres. 0 = untouched. */
  height: (lx: number, lz: number) => number;
  /** Where the label sits above the centre, in metres. */
  labelY: number;
}

const PLOT = 48; // metres between exhibit centres
const SIZE_M = 144; // metres
const col = (i: number) => PLOT / 2 + i * PLOT;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

/** Deterministic value noise, so every client builds the same rough ground. */
function valueNoise(x: number, z: number) {
  const hash = (i: number, j: number) => {
    let h = (i * 374761393 + j * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const u = smooth(x - xi);
  const v = smooth(z - zi);
  const a = hash(xi, zi);
  const b = hash(xi + 1, zi);
  const c = hash(xi, zi + 1);
  const d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export const EXHIBITS: Exhibit[] = [
  // ---- north row: what it does well
  {
    x: col(0),
    z: col(0),
    title: "Cliff and ramp",
    body: "An 8 m plateau. Its edges rise across one 2 m cell (76°): the steepest the grid can make, so every cliff leans. The ramp on the south side is 22°.",
    labelY: 12,
    height(lx, lz) {
      const plateau = Math.max(Math.abs(lx), Math.abs(lz)) <= 10 ? 8 : 0;
      const ramp = Math.abs(lx) <= 4 && lz > 10 && lz < 30 ? 8 * (1 - (lz - 10) / 20) : 0;
      return Math.max(plateau, ramp);
    },
  },
  {
    x: col(1),
    z: col(0),
    title: "Terraces",
    body: "1.5 m steps every 4 m. Each step is a slope across one cell, not a sharp edge: crisp ledges need pieces.",
    labelY: 11,
    height(lx, lz) {
      const d = Math.max(Math.abs(lx), Math.abs(lz));
      return Math.max(0, Math.min(5, Math.floor((20 - d) / 4))) * 1.5;
    },
  },
  {
    x: col(2),
    z: col(0),
    title: "Crater",
    body: "A rim and a bowl. Smooth shapes read well; curves come out faceted at 2 m.",
    labelY: 7,
    height(lx, lz) {
      const d = Math.hypot(lx, lz);
      const rim = 3 * Math.exp(-(((d - 12) / 3) ** 2));
      const bowl = d < 10 ? -5 * (1 - (d / 10) ** 2) : 0;
      return d > 22 ? 0 : rim + bowl;
    },
  },
  // ---- middle row
  {
    x: col(0),
    z: col(1),
    title: "Ridge along the grid",
    body: "Runs east-west, along cell edges, so the crest is sharp and clean.",
    labelY: 9,
    height(lx, lz) {
      return Math.abs(lx) <= 18 ? 5 * Math.max(0, 1 - Math.abs(lz) / 6) : 0;
    },
  },
  {
    x: col(1),
    z: col(1),
    title: "Rough ground",
    body: "Random heights. Reads as rocky, broken ground; any detail finer than 2 m is lost.",
    labelY: 7,
    height(lx, lz) {
      const d = Math.hypot(lx, lz);
      const fade = 1 - smooth((d - 14) / 8);
      const n = valueNoise(lx / 6, lz / 6) * 2 + valueNoise(lx / 2.5, lz / 2.5) - 1.5;
      return fade * n * 2;
    },
  },
  {
    x: col(2),
    z: col(1),
    title: "Winding channel",
    body: "A riverbed 3 m deep. With fixed splits (press Y) its diagonal banks stair-step along the cells; fitted splits smooth them.",
    labelY: 5,
    height(lx, lz) {
      if (Math.abs(lx) > 22) return 0;
      const centre = 7 * Math.sin(lx / 6);
      const d = Math.abs(lz - centre);
      return -3 * (1 - smooth((d - 2) / 3));
    },
  },
  // ---- south row: where it breaks down
  {
    x: col(0),
    z: col(2),
    title: "Diagonal ridges",
    body: "Left runs NW to SE, right runs NE to SW. With one fixed split direction (press Y) the right-hand crest saw-tooths; with fitted splits, each cell picks its diagonal and both crests are clean.",
    labelY: 8,
    height(lx, lz) {
      return Math.max(ridgeAlong(lx + 9, lz, 1), ridgeAlong(lx - 9, lz, -1));
    },
  },
  {
    x: col(1),
    z: col(2),
    title: "Small features: breaks down",
    body: "Left: a 1 m ditch vanishes, because no corner falls inside it. Middle: a 4 m ditch shows. Right: 1 m bumps either disappear or become 4 m-wide pyramids, depending on where they sit.",
    labelY: 5,
    height(lx, lz) {
      if (Math.abs(lz) > 18) return 0;
      if (lx >= -9.5 && lx <= -8.5) return -1.2; // 1 m ditch between corners
      if (Math.abs(lx) <= 2) return -1.5; // 4 m ditch
      const bumps = [
        [9.3, -8],
        [9.0, 0.7],
        [10, 8], // lands exactly on a corner
      ];
      return bumps.some(([bx, bz]) => Math.hypot(lx - bx, lz - bz) <= 0.5) ? 1.5 : 0;
    },
  },
  {
    x: col(2),
    z: col(2),
    title: "Spike and thin wall: breaks down",
    body: "One raised corner becomes a 4 m-wide spike. A one-corner-thick 'wall' becomes a 4 m-wide tent. Walls, posts and overhangs need pieces, not terrain.",
    labelY: 9,
    height(lx, lz) {
      // Exact corner positions: these land on corners at every spacing (2, 1, 0.5 m).
      if (lx === -8 && lz === 0) return 6;
      if (lz === 0 && lx >= 2 && lx <= 16) return 3;
      return 0;
    },
  },
];

/** A straight ridge 4 m high and 6 m wide along a diagonal: dir 1 = NW-SE, -1 = NE-SW. */
function ridgeAlong(x: number, z: number, dir: 1 | -1) {
  const across = Math.abs(x - dir * z) / Math.SQRT2;
  const along = Math.abs(x + dir * z) / Math.SQRT2;
  if (along > 10) return 0;
  return 4 * Math.max(0, 1 - across / 3);
}

/** The intended surface: every exhibit's shape, in world metres. */
export function galleryHeight(x: number, z: number): number {
  let h = 0;
  for (const e of EXHIBITS) {
    const lx = x - e.x;
    const lz = z - e.z;
    if (Math.abs(lx) <= PLOT / 2 && Math.abs(lz) <= PLOT / 2) h += e.height(lx, lz);
  }
  return h;
}

/**
 * The gallery at a given terrain spacing in metres (2, 1 or 0.5): same shapes, sampled
 * finer. With fitSplits, each cell's diagonal is chosen to follow the shapes.
 */
export function galleryTerrain(spacing = 1, fitSplits = true): Terrain {
  const n = Math.round(SIZE_M / spacing);
  const t = new Terrain(n, n, 0, spacing);
  t.shape(galleryHeight);
  if (fitSplits) t.fitSplits(galleryHeight);
  return t;
}

export const GALLERY_START = { x: col(1), y: 16, z: SIZE_M + 8, yaw: 0, pitch: -0.25 };
