// Route tests for the maps in public/maps: anything meant to be walkable is walked.
import { readFileSync } from "node:fs";
import { decodeMap, walkRoute } from "@eightway/engine-shared";
import { describe, expect, it } from "vitest";

const load = (name: string) =>
  decodeMap(new Uint8Array(readFileSync(new URL(`../../public/maps/${name}.ewmap`, import.meta.url))));

describe("gallery", () => {
  const world = load("gallery");
  it("the ramp leads onto the plateau; its cliffs don't", () => {
    expect(walkRoute(world, { x: 24, z: 50 }, [{ x: 24, z: 24 }]).ok).toBe(true);
    expect(walkRoute(world, { x: 24, z: 4 }, [{ x: 24, z: 24 }]).ok).toBe(false);
    expect(walkRoute(world, { x: 2, z: 24 }, [{ x: 24, z: 24 }]).ok).toBe(false);
  });
  it("the terraces can be climbed step by step", () => {
    expect(walkRoute(world, { x: 72, z: 46 }, [{ x: 72, z: 24 }]).high).toBeGreaterThan(6);
  });
});

describe("hills", () => {
  it("from the spawn to the top of the hill", () => {
    const m = load("hills");
    const r = walkRoute(m, m.info.spawn ?? { x: 0, z: 0 }, [{ x: 30, z: 34 }]);
    expect(r.ok).toBe(true);
    expect(r.high).toBeGreaterThan(7);
  });
});

describe("valley", () => {
  it("from the spawn along the road, across the terrace and down to the ford", () => {
    const m = load("valley");
    const r = walkRoute(m, m.info.spawn ?? { x: 0, z: 0 }, [
      { x: 186, z: 126 },
      { x: 160, z: 130 },
      { x: 134, z: 136 },
      { x: 100, z: 142 },
    ]);
    expect(r.problem).toBeUndefined();
    expect(r.ok).toBe(true);
  });
});
