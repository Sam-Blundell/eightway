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

describe("crossing", () => {
  const m = load("crossing");
  // The path spirals up the fort's hill from the south-west.
  const path =
    "134.8,59.2 139.4,62.3 144.6,64.1 150,64.5 155.2,63.5 159.9,61.2 163.8,57.8 166.6,53.6 168.2,48.9 168.5,44 167.5,39.3 165.4,35.1 162.4,31.6 158.6,29.1 154.4,27.7 150,27.5 145.8,28.4 142.1,30.3 139,33"
      .split(" ")
      .map((p) => {
        const [x, z] = p.split(",").map(Number);
        return { x, z };
      });
  it("from the spawn, over the ford and up the path into the fort", () => {
    const r = walkRoute(m, m.info.spawn ?? { x: 0, z: 0 }, [{ x: 96, z: 96 }, ...path, { x: 150, z: 45 }]);
    expect(r.problem).toBeUndefined();
    expect(r.high).toBeGreaterThan(15);
  });
  it("not straight up the fort's side, nor across the river away from the ford", () => {
    expect(walkRoute(m, { x: 110, z: 45 }, [{ x: 150, z: 45 }]).ok).toBe(false);
    expect(walkRoute(m, { x: 40, z: 60 }, [{ x: 60, z: 40 }]).ok).toBe(false);
  });
});
