// What you see must be what you stand on: the mesh's triangles must give the same
// height as Terrain.heightAt() everywhere.
import { applyEdit, parseEdit, Split, Terrain } from "@eightway/engine-shared";
import { describe, expect, it } from "vitest";
import { terrainGeometry, updateTerrainGeometry } from "./terrain-mesh.ts";

/** Height of the triangle (a, b, c) at (x, z), or NaN if (x, z) is outside it. */
function triHeight(a: number[], b: number[], c: number[], x: number, z: number) {
  const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
  const w1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
  const w2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
  const w3 = 1 - w1 - w2;
  const eps = -1e-9;
  if (w1 < eps || w2 < eps || w3 < eps) return Number.NaN;
  return w1 * a[1] + w2 * b[1] + w3 * c[1];
}

describe.each([2, 1, 0.5])("terrain mesh at %s m spacing", (spacing) => {
  const t = new Terrain(6, 5, 0, spacing);
  t.shape((x, z) => Math.sin(x * 0.9) * 2 + Math.cos(z * 0.6) * 1.5 + x * 0.1);
  // A mix of both split directions.
  for (let cz = 0; cz < t.depth; cz++)
    for (let cx = 0; cx < t.width; cx++) if ((cx * 7 + cz * 3) % 5 < 2) t.setSplit(cx, cz, Split.NeSw);
  const pos = terrainGeometry(t).getAttribute("position");

  it("has two triangles per cell", () => {
    expect(pos.count).toBe(t.width * t.depth * 6);
  });

  it("matches heightAt everywhere", () => {
    const tris: number[][][] = [];
    for (let i = 0; i < pos.count; i += 3) {
      tris.push([0, 1, 2].map((k) => [pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)]));
    }
    let seed = 42;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let n = 0; n < 500; n++) {
      const x = rnd() * t.sizeX;
      const z = rnd() * t.sizeZ;
      const cell = Math.floor(z / t.spacing) * t.width + Math.floor(x / t.spacing);
      const candidates = tris.slice(cell * 2, cell * 2 + 2).map(([a, b, c]) => triHeight(a, b, c, x, z));
      const drawn = candidates.find((h) => !Number.isNaN(h));
      expect(drawn).toBeDefined();
      expect(drawn as number).toBeCloseTo(t.heightAt(x, z), 5);
    }
  });

  it("faces upward", () => {
    const normals = terrainGeometry(t).getAttribute("normal");
    for (let i = 0; i < normals.count; i++) expect(normals.getY(i)).toBeGreaterThan(0);
  });
});

describe("updating part of the mesh", () => {
  it("gives the same mesh as building it again", () => {
    const t = new Terrain(40, 30, 0, 1);
    t.shape((x, z) => Math.sin(x * 0.3) + z * 0.05);
    const g = terrainGeometry(t);
    const r = applyEdit(t, parseEdit({ op: "raise", x: 12, z: 9, radius: 5, amount: 4 }));
    if (!r) throw new Error("the edit should change something");
    // The cells around the changed corners, two more each way for splits.
    updateTerrainGeometry(g, t, r.ix0 - 3, r.iz0 - 3, r.ix1 + 3, r.iz1 + 3);
    const fresh = terrainGeometry(t);
    for (const name of ["position", "normal", "uv"]) {
      expect([...(g.getAttribute(name).array as Float32Array)]).toEqual([
        ...(fresh.getAttribute(name).array as Float32Array),
      ]);
    }
  });
});
