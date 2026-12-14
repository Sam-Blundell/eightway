import { BOUNDARY_WALL_HEIGHT, BOUNDARY_WALL_THICKNESS, Terrain } from "@eightway/engine-shared";
import { describe, expect, it } from "vitest";
import { boundaryWallGeometry } from "./boundary-wall.ts";

describe("boundary wall", () => {
  it("stands its height above the ground all round the edge, outside the map", () => {
    const t = new Terrain(6, 4, 0, 1);
    t.shape((x, z) => x * 0.5 + z);
    const p = boundaryWallGeometry(t).getAttribute("position");
    let maxOut = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      // Nothing inside the map.
      expect(x <= 1e-6 || x >= 6 - 1e-6 || z <= 1e-6 || z >= 4 - 1e-6).toBe(true);
      maxOut = Math.max(maxOut, -x, x - 6, -z, z - 4);
    }
    expect(maxOut).toBeCloseTo(BOUNDARY_WALL_THICKNESS, 6);
    // The top of the inner face over each edge corner.
    const tops = new Set<string>();
    for (let i = 0; i < p.count; i++) tops.add(`${p.getX(i)},${p.getY(i)},${p.getZ(i)}`);
    for (let ix = 0; ix <= 6; ix++) {
      expect(tops.has(`${ix},${t.corner(ix, 0) + BOUNDARY_WALL_HEIGHT},0`)).toBe(true);
      expect(tops.has(`${ix},${t.corner(ix, 4) + BOUNDARY_WALL_HEIGHT},4`)).toBe(true);
    }
  });
});
