import { describe, expect, it } from "vitest";
import { raycastTerrain } from "./raycast.ts";
import { Terrain } from "./terrain.ts";

describe("raycastTerrain", () => {
  const t = new Terrain(64, 64, 0, 1);
  t.shape((x) => (x > 40 ? 10 : 0));

  it("finds the ground straight below", () => {
    const hit = raycastTerrain(t, { x: 10, y: 20, z: 10 }, { x: 0, y: -1, z: 0 });
    expect(hit?.y).toBe(0);
    expect(hit?.distance).toBeCloseTo(20, 3);
  });

  it("hits the face of a cliff before the ground beyond it", () => {
    const hit = raycastTerrain(t, { x: 10, y: 5, z: 10 }, { x: 1, y: 0, z: 0 });
    expect(hit?.x).toBeGreaterThan(40);
    expect(hit?.x).toBeLessThan(41);
    expect(hit?.y).toBeCloseTo(5, 2);
  });

  it("comes in from outside the map", () => {
    const hit = raycastTerrain(t, { x: -20, y: 10, z: 10 }, { x: 1, y: -0.5, z: 0 });
    expect(hit?.x).toBeCloseTo(0, 2);
  });

  it("misses when looking up, and starts nowhere underground", () => {
    expect(raycastTerrain(t, { x: 10, y: 5, z: 10 }, { x: 0, y: 1, z: 0 })).toBeNull();
    expect(raycastTerrain(t, { x: 50, y: 5, z: 10 }, { x: 0, y: -1, z: 0 })).toBeNull();
  });
});
