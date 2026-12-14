import { describe, expect, it } from "vitest";

import { HEIGHT_UNIT } from "../units.ts";
import { Split, SplitMode, Terrain } from "./terrain.ts";

// Most tests use 2 m spacing so the numbers stay readable.
const CELL = 2;
const T = (w: number, d: number, base = 0) => new Terrain(w, d, base, CELL);

describe("Terrain", () => {
  it("starts flat at the base height", () => {
    const t = T(4, 3, 1.5);
    expect(t.heightAt(3.3, 2.1)).toBe(1.5);
    expect(t.sizeX).toBe(4 * CELL);
    expect(t.sizeZ).toBe(3 * CELL);
  });

  it("rejects sizes that aren't whole cells", () => {
    expect(() => T(0, 4)).toThrow();
    expect(() => new Terrain(2.5, 4)).toThrow();
  });

  it("returns the corner heights exactly at the corners", () => {
    const t = T(2, 2);
    t.setCorner(1, 1, 3);
    expect(t.heightAt(CELL, CELL)).toBe(3);
    expect(t.heightAt(0, 0)).toBe(0);
  });

  it("interpolates across a slope", () => {
    const t = T(1, 1);
    // Rising 2 m from west to east.
    t.setCorner(1, 0, 2);
    t.setCorner(1, 1, 2);
    expect(t.heightAt(CELL / 2, CELL / 4)).toBeCloseTo(1, 6);
    expect(t.heightAt(CELL / 2, (CELL * 3) / 4)).toBeCloseTo(1, 6);
  });

  it("splits a cell along the (x0,z0)-(x1,z1) diagonal when its ends are level", () => {
    const t = T(1, 1);
    // Only the north-east corner is raised. Along the split diagonal it contributes
    // half its height; off the diagonal the two triangles disagree, which pins the split.
    t.setCorner(1, 0, 4);
    expect(t.heightAt(CELL / 2, CELL / 2)).toBeCloseTo(0, 6); // on the diagonal: h00 and h11 are both 0
    expect(t.heightAt(CELL * 0.75, CELL * 0.25)).toBeCloseTo(2, 6); // north-east triangle
    expect(t.heightAt(CELL * 0.25, CELL * 0.75)).toBeCloseTo(0, 6); // south-west triangle
  });

  it("is continuous across cell edges", () => {
    const t = T(3, 3);
    t.shape((x, z) => Math.sin(x * 0.7) + Math.cos(z * 0.4) * 2);
    for (const z of [0.3, 2.9, 4.5]) {
      const edge = CELL * 2;
      expect(t.heightAt(edge - 1e-9, z)).toBeCloseTo(t.heightAt(edge + 1e-9, z), 6);
    }
  });

  it("includes its far edges and is NaN beyond them", () => {
    const t = T(2, 2, 1);
    expect(t.heightAt(t.sizeX, t.sizeZ)).toBe(1);
    expect(t.heightAt(-0.01, 1)).toBeNaN();
    expect(t.heightAt(1, t.sizeZ + 0.01)).toBeNaN();
  });

  it("shape() sees each corner's position in metres", () => {
    const t = T(2, 1);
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
    expect(t.heightAt(1.25, 1)).toBeCloseTo(0.5, 6); // half a terrain cell along an edge
    t.shape((x, z) => x + z);
    expect(t.corner(8, 8)).toBe(8);
  });

  it("rejects a spacing that isn't positive", () => {
    expect(() => new Terrain(2, 2, 0, 0)).toThrow();
  });

  it("splits along the other diagonal when a cell asks to", () => {
    const t = T(1, 1);
    t.setCorner(1, 0, 4); // raise the north-east corner
    t.setSplit(0, 0, Split.NeSw);
    // Now the raised corner is on the split diagonal, so the centre gets half of it.
    expect(t.heightAt(CELL / 2, CELL / 2)).toBeCloseTo(2, 6);
    expect(t.heightAt(CELL * 0.25, CELL * 0.25)).toBeCloseTo(1, 6); // north-west triangle
    expect(t.heightAt(CELL * 0.75, CELL * 0.75)).toBeCloseTo(1, 6); // south-east triangle
  });

  it("stores heights in whole height units", () => {
    const t = T(1, 1);
    t.setCorner(0, 0, 0.3);
    expect(t.corner(0, 0)).toBe(Math.round(0.3 / HEIGHT_UNIT) * HEIGHT_UNIT);
    t.setCorner(0, 0, 1e6); // clamped to what 16 bits hold
    expect(t.corner(0, 0)).toBeCloseTo(512, 1);
  });

  it("splits a NE-SW ridge along its crest from the heights alone", () => {
    const ridge = (x: number, z: number) => 4 * Math.max(0, 1 - Math.abs(x + z - 6) / Math.SQRT2 / 3);
    const t = new Terrain(6, 6, 0, 1);
    t.shape(ridge);
    // The cells the crest passes through split along it, so the crest line is exact.
    for (let cx = 0; cx < 6; cx++) expect(t.split(cx, 5 - cx)).toBe(Split.NeSw);
    for (let k = 0.5; k < 6; k += 0.5) expect(t.heightAt(k, 6 - k)).toBeCloseTo(4, 6);
  });

  it("keeps splits up to date as corners change", () => {
    const t = T(3, 3);
    expect(t.split(1, 1)).toBe(Split.NwSe);
    for (let i = 0; i <= 3; i++) t.setCorner(3 - i, i, 3); // a ridge from NE to SW
    expect(t.split(1, 1)).toBe(Split.NeSw);
    t.setSplitMode(1, 1, SplitMode.NwSe);
    expect(t.split(1, 1)).toBe(Split.NwSe);
    t.setSplitMode(1, 1, SplitMode.Auto);
    expect(t.split(1, 1)).toBe(Split.NeSw);
  });

  it("gives the slope of the triangle under a point", () => {
    const t = T(4, 4);
    t.shape((x, z) => x * 0.5 - z * 0.25);
    const g = t.slopeAt(3.3, 2.7);
    expect(g.x).toBeCloseTo(0.5, 6);
    expect(g.z).toBeCloseTo(-0.25, 6);
    expect(t.slopeAt(-1, 0)).toEqual({ x: 0, z: 0 });
  });
});
