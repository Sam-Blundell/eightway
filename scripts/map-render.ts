// A top-down picture of a map: shaded relief, contour lines, a labelled metre grid and
// the spawn point. For people and agents to see a map's shape without running the game.
import type { WorldMap } from "@eightway/engine-shared";
import { encode } from "fast-png";

export interface RenderOptions {
  /** Just this part of the map: x0, z0, x1, z1 in metres. Default: all of it. */
  area?: [number, number, number, number];
  /** Pixels per metre. Default: as many as fit about 1600 px, at least 1. */
  scale?: number;
  /** Metres between contour lines. Default: picked from the height range. */
  contour?: number;
  /** Metres between grid lines. Default 16, or 64 on big maps. */
  grid?: number;
}

export interface Rendered {
  png: Uint8Array;
  scale: number;
  contour: number;
  grid: number;
  margin: number;
  /** The part of the map drawn, metres. */
  area: [number, number, number, number];
}

const MARGIN = 30;

export function renderMap(m: WorldMap, opts: RenderOptions = {}): Rendered {
  const t = m.terrain;
  const [ox, oz, ex, ez] = opts.area ?? [0, 0, t.sizeX, t.sizeZ];
  const x0 = Math.max(0, Math.min(ox, t.sizeX));
  const z0 = Math.max(0, Math.min(oz, t.sizeZ));
  const sx = Math.max(1, Math.min(ex, t.sizeX) - x0);
  const sz = Math.max(1, Math.min(ez, t.sizeZ) - z0);
  const biggest = Math.max(sx, sz);
  const scale = opts.scale ?? Math.max(1, Math.min(16, Math.floor(1600 / biggest)));
  const range = t.heightRange();
  const span = Math.max(range.max - range.min, 0.01);
  const contour = opts.contour ?? [0.5, 1, 2, 5, 10, 20, 50].find((c) => span / c <= 30) ?? 100;
  const grid = opts.grid ?? (biggest > 512 ? 64 : biggest > 128 ? 16 : biggest > 48 ? 8 : 4);
  const w = Math.round(sx * scale) + MARGIN + 20;
  const h = Math.round(sz * scale) + MARGIN + 8;
  const img = new Uint8Array(w * h * 4).fill(255);
  const put = (px: number, py: number, rgb: number[], a = 1) => {
    if (px < 0 || py < 0 || px >= w || py >= h) return;
    const i = (py * w + px) * 4;
    for (let k = 0; k < 3; k++) img[i + k] = Math.round(img[i + k] * (1 - a) + rgb[k] * a);
  };

  // Heights at every pixel centre, as the game sees them (splits included).
  const mw = Math.round(sx * scale);
  const mh = Math.round(sz * scale);
  const hs = new Float64Array(mw * mh);
  for (let py = 0; py < mh; py++) {
    for (let px = 0; px < mw; px++) hs[py * mw + px] = t.heightAt(x0 + (px + 0.5) / scale, z0 + (py + 0.5) / scale);
  }
  const at = (px: number, py: number) => hs[Math.min(Math.max(py, 0), mh - 1) * mw + Math.min(Math.max(px, 0), mw - 1)];

  for (let py = 0; py < mh; py++) {
    for (let px = 0; px < mw; px++) {
      const hh = at(px, py);
      // Light from the north-west, as on most maps.
      const dx = (at(px + 1, py) - at(px - 1, py)) * scale * 0.5;
      const dz = (at(px, py + 1) - at(px, py - 1)) * scale * 0.5;
      const shade = Math.min(1.15, Math.max(0.35, 0.85 + ((-dx - dz) * 0.35) / Math.hypot(1, dx, dz)));
      const rgb = tint((hh - range.min) / span).map((c) => Math.min(255, c * shade));
      // Contours where the band changes between neighbouring pixels.
      const band = Math.floor(hh / contour);
      const edge = band !== Math.floor(at(px + 1, py) / contour) || band !== Math.floor(at(px, py + 1) / contour);
      const major = edge && Math.floor(Math.max(hh, at(px + 1, py), at(px, py + 1)) / contour) % 5 === 0;
      put(MARGIN + px, MARGIN + py, rgb);
      if (edge) put(MARGIN + px, MARGIN + py, [40, 30, 20], major ? 0.75 : 0.35);
    }
  }

  // Grid and labels: metres east along the top, metres south down the left.
  for (let g = Math.ceil(x0 / grid) * grid; g <= x0 + sx; g += grid) {
    const px = MARGIN + Math.min(Math.round((g - x0) * scale), mw - 1);
    for (let py = MARGIN; py < MARGIN + mh; py++) put(px, py, [255, 255, 255], 0.35);
    for (let py = MARGIN - 4; py < MARGIN; py++) put(px, py, [0, 0, 0]);
    text(put, String(g), px - textWidth(String(g)) / 2, MARGIN - 16);
  }
  for (let g = Math.ceil(z0 / grid) * grid; g <= z0 + sz; g += grid) {
    const py = MARGIN + Math.min(Math.round((g - z0) * scale), mh - 1);
    for (let px = MARGIN; px < MARGIN + mw; px++) put(px, py, [255, 255, 255], 0.35);
    for (let px = MARGIN - 4; px < MARGIN; px++) put(px, py, [0, 0, 0]);
    text(put, String(g), MARGIN - 6 - textWidth(String(g)), py - 5);
  }

  // Spawn: a red dot with a tick the way it faces (yaw 0 = north).
  if (m.info.spawn) {
    const px = MARGIN + (m.info.spawn.x - x0) * scale;
    const py = MARGIN + (m.info.spawn.z - z0) * scale;
    const yaw = m.info.spawn.yaw ?? 0;
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++)
        if (dx * dx + dy * dy <= 16) put(Math.round(px + dx), Math.round(py + dy), [220, 30, 30]);
    }
    for (let k = 4; k < 14; k++) {
      put(Math.round(px - Math.sin(yaw) * k), Math.round(py - Math.cos(yaw) * k), [220, 30, 30]);
    }
  }

  return {
    png: encode({ width: w, height: h, data: img, channels: 4, depth: 8 }),
    scale,
    contour,
    grid,
    margin: MARGIN,
    area: [x0, z0, x0 + sx, z0 + sz],
  };
}

/** Low ground dark green, through olive and tan, to pale rock at the top. */
function tint(f: number): number[] {
  const stops = [
    [0, [52, 92, 40]],
    [0.35, [112, 146, 70]],
    [0.7, [176, 160, 112]],
    [1, [222, 214, 196]],
  ] as const;
  const x = Math.min(1, Math.max(0, f));
  for (let i = 1; i < stops.length; i++) {
    const [f1, c1] = stops[i];
    const [f0, c0] = stops[i - 1];
    if (x <= f1) {
      const u = (x - f0) / (f1 - f0);
      return c0.map((c, k) => c + (c1[k] - c) * u);
    }
  }
  return [...stops[stops.length - 1][1]];
}

// A 3 x 5 pixel font for numbers, drawn at double size.
const GLYPHS: Record<string, string> = {
  "0": "111101101101111",
  "1": "010110010010111",
  "2": "111001111100111",
  "3": "111001111001111",
  "4": "101101111001001",
  "5": "111100111001111",
  "6": "111100111101111",
  "7": "111001001001001",
  "8": "111101111101111",
  "9": "111101111001111",
  "-": "000000111000000",
};
const textWidth = (s: string) => s.length * 8 - 2;

function text(put: (x: number, y: number, rgb: number[]) => void, s: string, x: number, y: number) {
  [...s].forEach((ch, n) => {
    const g = GLYPHS[ch];
    if (!g) return;
    for (let i = 0; i < 15; i++) {
      if (g[i] !== "1") continue;
      const gx = x + n * 8 + (i % 3) * 2;
      const gy = y + Math.floor(i / 3) * 2;
      for (const [ox, oy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ])
        put(Math.round(gx + ox), Math.round(gy + oy), [20, 20, 20]);
    }
  });
}
