import { HEIGHT_UNIT, TERRAIN_SPACING } from "../units.ts";

/** Which diagonal a terrain cell is split along. */
export enum Split {
  /** (x0, z0)-(x1, z1): north-west to south-east. */
  NwSe = 0,
  /** (x1, z0)-(x0, z1): north-east to south-west. */
  NeSw = 1,
}

/** How a cell's split is chosen. Stored in map files, so the values are fixed. */
export enum SplitMode {
  /** From the heights around the cell (see Terrain.autoSplit). */
  Auto = 0,
  /** Always north-west to south-east. */
  NwSe = 1,
  /** Always north-east to south-west. */
  NeSw = 2,
}

/** Catmull-Rom weights halfway between the middle two of four points, times 16. */
const CATMULL_ROM_HALF = [-1, 9, 9, -1];

const MIN_UNITS = -32768;
const MAX_UNITS = 32767;

/** A height in metres as whole HEIGHT_UNIT steps, clamped to what 16 bits hold. */
export const heightToUnits = (h: number) => Math.min(Math.max(Math.round(h / HEIGHT_UNIT), MIN_UNITS), MAX_UNITS);

/**
 * Heightmap terrain over a grid of terrain cells. Heights are stored per cell
 * *corner*, so a cell can slope, as whole HEIGHT_UNIT steps. Each cell is two
 * triangles, split along one diagonal (see Split and SplitMode). heightAt() and the
 * renderer use the same split, so what you see is what you stand on.
 *
 * Terrain cells are `spacing` metres across, which may be finer than the 2 m building
 * grid (CELL). Coordinates: x runs east, z runs south, y is up. Terrain cell (cx, cz)
 * covers x in [cx * spacing, (cx + 1) * spacing), and likewise for z.
 */
export class Terrain {
  /** Terrain cells along x. */
  readonly width: number;
  /** Terrain cells along z. */
  readonly depth: number;
  /** Metres between corners. */
  readonly spacing: number;
  /** (width + 1) * (depth + 1) corner heights in HEIGHT_UNIT steps, row by row along x. */
  readonly heights: Int16Array;
  /** How each cell's split is chosen, row by row along x. */
  readonly splitModes: Uint8Array;
  /** Each cell's split as it stands. Kept up to date by every method that changes heights or modes. */
  readonly splits: Uint8Array;

  constructor(width: number, depth: number, baseHeight = 0, spacing = TERRAIN_SPACING) {
    if (!Number.isInteger(width) || !Number.isInteger(depth) || width < 1 || depth < 1) {
      throw new Error(`Terrain size must be whole cells, got ${width} x ${depth}`);
    }
    if (!(spacing > 0)) throw new Error(`Terrain spacing must be positive, got ${spacing}`);
    this.width = width;
    this.depth = depth;
    this.spacing = spacing;
    this.heights = new Int16Array((width + 1) * (depth + 1)).fill(heightToUnits(baseHeight));
    this.splitModes = new Uint8Array(width * depth);
    this.splits = new Uint8Array(width * depth);
  }

  /** Size in metres. */
  get sizeX() {
    return this.width * this.spacing;
  }
  get sizeZ() {
    return this.depth * this.spacing;
  }

  /** Corner height in metres. Corners outside the grid are clamped to the edge. */
  corner(ix: number, iz: number): number {
    const x = Math.min(Math.max(ix, 0), this.width);
    const z = Math.min(Math.max(iz, 0), this.depth);
    return this.heights[z * (this.width + 1) + x] * HEIGHT_UNIT;
  }

  /** Set a corner's height in metres, rounded to HEIGHT_UNIT. Corners outside the grid are ignored. */
  setCorner(ix: number, iz: number, h: number) {
    if (ix < 0 || iz < 0 || ix > this.width || iz > this.depth) return;
    this.heights[iz * (this.width + 1) + ix] = heightToUnits(h);
    // autoSplit reads corners up to two cells away.
    this.updateSplits(ix - 2, iz - 2, ix + 2, iz + 2);
  }

  split(cx: number, cz: number): Split {
    return this.splits[cz * this.width + cx] as Split;
  }

  splitMode(cx: number, cz: number): SplitMode {
    return this.splitModes[cz * this.width + cx] as SplitMode;
  }

  setSplitMode(cx: number, cz: number, mode: SplitMode) {
    if (cx < 0 || cz < 0 || cx >= this.width || cz >= this.depth) return;
    this.splitModes[cz * this.width + cx] = mode;
    this.updateSplits(cx, cz, cx + 1, cz + 1);
  }

  /** Force one cell's split, overriding the automatic choice. */
  setSplit(cx: number, cz: number, s: Split) {
    this.setSplitMode(cx, cz, s === Split.NwSe ? SplitMode.NwSe : SplitMode.NeSw);
  }

  /**
   * Recompute splits for cells in [cx0, cx1) x [cz0, cz1), clipped to the grid. Methods
   * here call it themselves; call it after writing `heights` or `splitModes` directly.
   */
  updateSplits(cx0 = 0, cz0 = 0, cx1 = this.width, cz1 = this.depth) {
    const x0 = Math.max(cx0, 0);
    const z0 = Math.max(cz0, 0);
    const x1 = Math.min(cx1, this.width);
    const z1 = Math.min(cz1, this.depth);
    for (let cz = z0; cz < z1; cz++) {
      for (let cx = x0; cx < x1; cx++) {
        const i = cz * this.width + cx;
        const mode = this.splitModes[i];
        if (mode === SplitMode.NwSe) this.splits[i] = Split.NwSe;
        else if (mode === SplitMode.NeSw) this.splits[i] = Split.NeSw;
        else this.splits[i] = this.autoSplit(cx, cz);
      }
    }
  }

  /**
   * The split the heights call for. Estimates the ground at the cell's centre from the
   * 4 x 4 corners around it (a Catmull-Rom curve each way), then picks the diagonal
   * whose midpoint is closer to that estimate. Ridges and valleys along either diagonal
   * keep a straight crest. Ties (flat ground, plain slopes) go north-west to south-east.
   * All in whole height units, so every machine picks the same splits.
   */
  autoSplit(cx: number, cz: number): Split {
    const row = this.width + 1;
    const h = this.heights;
    let centre = 0; // the estimate, times 256
    for (let j = 0; j < 4; j++) {
      const iz = Math.min(Math.max(cz - 1 + j, 0), this.depth);
      for (let i = 0; i < 4; i++) {
        const ix = Math.min(Math.max(cx - 1 + i, 0), this.width);
        centre += CATMULL_ROM_HALF[i] * CATMULL_ROM_HALF[j] * h[iz * row + ix];
      }
    }
    const c = cz * row + cx;
    const nwse = 128 * (h[c] + h[c + row + 1]); // midpoints, times 256
    const nesw = 128 * (h[c + 1] + h[c + row]);
    return Math.abs(centre - nesw) < Math.abs(centre - nwse) ? Split.NeSw : Split.NwSe;
  }

  /** Is (x, z) in metres over the terrain? */
  contains(x: number, z: number) {
    return x >= 0 && z >= 0 && x <= this.sizeX && z <= this.sizeZ;
  }

  /** Terrain height at a world position, or NaN outside the terrain. */
  heightAt(x: number, z: number): number {
    if (!this.contains(x, z)) return Number.NaN;
    const fx = x / this.spacing;
    const fz = z / this.spacing;
    // The far edges belong to the last cell, not a cell beyond the grid.
    const cx = Math.min(Math.floor(fx), this.width - 1);
    const cz = Math.min(Math.floor(fz), this.depth - 1);
    const u = fx - cx;
    const v = fz - cz;
    const h00 = this.corner(cx, cz);
    const h10 = this.corner(cx + 1, cz);
    const h01 = this.corner(cx, cz + 1);
    const h11 = this.corner(cx + 1, cz + 1);
    if (this.split(cx, cz) === Split.NwSe) {
      // Triangles (0,0)-(1,0)-(1,1) when u >= v, else (0,0)-(1,1)-(0,1).
      if (u >= v) return h00 + (h10 - h00) * u + (h11 - h10) * v;
      return h00 + (h11 - h01) * u + (h01 - h00) * v;
    }
    // Triangles (0,0)-(1,0)-(0,1) when u + v <= 1, else (1,0)-(1,1)-(0,1).
    if (u + v <= 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
    return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }

  /**
   * How the ground slopes at a world position: metres of rise per metre east (x) and
   * south (z), for the triangle under the point. Zero outside the terrain.
   */
  slopeAt(x: number, z: number): { x: number; z: number } {
    if (!this.contains(x, z)) return { x: 0, z: 0 };
    const fx = x / this.spacing;
    const fz = z / this.spacing;
    const cx = Math.min(Math.floor(fx), this.width - 1);
    const cz = Math.min(Math.floor(fz), this.depth - 1);
    const u = fx - cx;
    const v = fz - cz;
    const h00 = this.corner(cx, cz);
    const h10 = this.corner(cx + 1, cz);
    const h01 = this.corner(cx, cz + 1);
    const h11 = this.corner(cx + 1, cz + 1);
    const s = this.spacing;
    // The same triangles as heightAt().
    if (this.split(cx, cz) === Split.NwSe) {
      if (u >= v) return { x: (h10 - h00) / s, z: (h11 - h10) / s };
      return { x: (h11 - h01) / s, z: (h01 - h00) / s };
    }
    if (u + v <= 1) return { x: (h10 - h00) / s, z: (h01 - h00) / s };
    return { x: (h11 - h01) / s, z: (h11 - h10) / s };
  }

  /** Reshape every corner: f gets the corner's position in metres and its current height. */
  shape(f: (x: number, z: number, h: number) => number) {
    for (let iz = 0; iz <= this.depth; iz++) {
      for (let ix = 0; ix <= this.width; ix++) {
        const i = iz * (this.width + 1) + ix;
        this.heights[i] = heightToUnits(f(ix * this.spacing, iz * this.spacing, this.heights[i] * HEIGHT_UNIT));
      }
    }
    this.updateSplits();
  }

  /** Lowest and highest corner, in metres. */
  heightRange(): { min: number; max: number } {
    let min = MAX_UNITS;
    let max = MIN_UNITS;
    for (const h of this.heights) {
      if (h < min) min = h;
      if (h > max) max = h;
    }
    return { min: min * HEIGHT_UNIT, max: max * HEIGHT_UNIT };
  }
}
