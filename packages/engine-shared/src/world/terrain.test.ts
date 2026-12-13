import { describe, expect, it } from "vitest";
import { TERRAIN_SPACING as CELL } from "../units.ts";
import { Terrain } from "./terrain.ts";

describe("Terrain", () => {
  it("starts flat at the base height", () => {
    const t = new Terrain(4, 3, 1.5);
    expect(t.heightAt(3.3, 2.1)).toBe(1.5);
    expect(t.sizeX).toBe(4 * CELL);
    expect(t.sizeZ).toBe(3 * CELL);
  });

  it("rejects sizes that aren't whole cells", () => {
    expect(() => new Terrain(0, 4)).toThrow();
    expect(() => new Terrain(2.5, 4)).toThrow();
  });

  it("returns the corner heights exactly at the corners", () => {
    const t = new Terrain(2, 2);
    t.setCorner(1, 1, 3);
    expect(t.heightAt(CELL, CELL)).toBe(3);
    expect(t.heightAt(0, 0)).toBe(0);
  });

  it("interpolates across a slope", () => {
    const t = new Terrain(1, 1);
    // Rising 2 m from west to east.
    t.setCorner(1, 0, 2);
    t.setCorner(1, 1, 2);
    expect(t.heightAt(CELL / 2, CELL / 4)).toBeCloseTo(1, 6);
    expect(t.heightAt(CELL / 2, (CELL * 3) / 4)).toBeCloseTo(1, 6);
  });

  it("splits each cell along the (x0,z0)-(x1,z1) diagonal", () => {
    const t = new Terrain(1, 1);
    // Only the north-east corner is raised. Along the split diagonal it contributes
    // half its height; off the diagonal the two triangles disagree, which pins the split.
    t.setCorner(1, 0, 4);
    expect(t.heightAt(CELL / 2, CELL / 2)).toBeCloseTo(0, 6); // on the diagonal: h00 and h11 are both 0
    expect(t.heightAt(CELL * 0.75, CELL * 0.25)).toBeCloseTo(2, 6); // north-east triangle
    expect(t.heightAt(CELL * 0.25, CELL * 0.75)).toBeCloseTo(0, 6); // south-west triangle
  });

  it("is continuous across cell edges", () => {
    const t = new Terrain(3, 3);
    t.shape((x, z) => Math.sin(x * 0.7) + Math.cos(z * 0.4) * 2);
    for (const z of [0.3, 2.9, 4.5]) {
      const edge = CELL * 2;
      expect(t.heightAt(edge - 1e-9, z)).toBeCloseTo(t.heightAt(edge + 1e-9, z), 6);
    }
  });

  it("includes its far edges and is NaN beyond them", () => {
    const t = new Terrain(2, 2, 1);
    expect(t.heightAt(t.sizeX, t.sizeZ)).toBe(1);
    expect(t.heightAt(-0.01, 1)).toBeNaN();
    expect(t.heightAt(1, t.sizeZ + 0.01)).toBeNaN();
  });

  it("shape() sees each corner's position in metres", () => {
    const t = new Terrain(2, 1);
    t.shape((x) => x);
    expect(t.corner(0, 0)).toBe(0);
    expect(t.corner(1, 0)).toBe(CELL);
    expect(t.corner(2, 1)).toBe(2 * CELL);
  });

  it("supports finer spacing than the building grid", () => {
    const t = new Terrain(8, 8, 0, 0.5);
    expect(t.sizeX).toBe(4);
    t.setCorner(2, 2, 1); // the corner at (1 m, 1 m)
    expect(t.heightAt(1, 1)).toBe(1);
    expect(t.heightAt(1.25, 1.25)).toBeCloseTo(0.5, 6); // halfway down the split diagonal
    t.shape((x, z) => x + z);
    expect(t.corner(8, 8)).toBe(8);
  });

  it("rejects a spacing that isn't positive", () => {
    expect(() => new Terrain(2, 2, 0, 0)).toThrow();
  });
});
