import { TERRAIN_SPACING } from "../units.ts";

/**
 * Heightmap terrain over a grid of terrain cells. Heights are stored per cell
 * *corner*, so a cell can slope. Each cell is two triangles split along its
 * (x0, z0)-(x1, z1) diagonal; heightAt() and the renderer must use the same split so
 * what you see is what you stand on.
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
  /** (width + 1) * (depth + 1) corner heights, row by row along x. */
  readonly heights: Float32Array;

  constructor(width: number, depth: number, baseHeight = 0, spacing = TERRAIN_SPACING) {
    if (!Number.isInteger(width) || !Number.isInteger(depth) || width < 1 || depth < 1) {
      throw new Error(`Terrain size must be whole cells, got ${width} x ${depth}`);
    }
    if (!(spacing > 0)) throw new Error(`Terrain spacing must be positive, got ${spacing}`);
    this.width = width;
    this.depth = depth;
    this.spacing = spacing;
    this.heights = new Float32Array((width + 1) * (depth + 1)).fill(baseHeight);
  }

  /** Size in metres. */
  get sizeX() {
    return this.width * this.spacing;
  }
  get sizeZ() {
    return this.depth * this.spacing;
  }

  /** Corner height. Corners outside the grid are clamped to the edge. */
  corner(ix: number, iz: number): number {
    const x = Math.min(Math.max(ix, 0), this.width);
    const z = Math.min(Math.max(iz, 0), this.depth);
    return this.heights[z * (this.width + 1) + x];
  }

  setCorner(ix: number, iz: number, h: number) {
    if (ix < 0 || iz < 0 || ix > this.width || iz > this.depth) return;
    this.heights[iz * (this.width + 1) + ix] = h;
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
    // Triangle (0,0)-(1,0)-(1,1) when u >= v, else (0,0)-(1,1)-(0,1).
    if (u >= v) return h00 + (h10 - h00) * u + (h11 - h10) * v;
    return h00 + (h11 - h01) * u + (h01 - h00) * v;
  }

  /** Reshape every corner: f gets the corner's position in metres and its current height. */
  shape(f: (x: number, z: number, h: number) => number) {
    for (let iz = 0; iz <= this.depth; iz++) {
      for (let ix = 0; ix <= this.width; ix++) {
        const i = iz * (this.width + 1) + ix;
        this.heights[i] = f(ix * this.spacing, iz * this.spacing, this.heights[i]);
      }
    }
  }
}
