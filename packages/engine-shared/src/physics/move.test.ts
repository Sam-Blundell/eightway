import { describe, expect, it } from "vitest";
import { GRAVITY, JUMP_SPEED, SIM_DT, WALK_SPEED } from "../units.ts";
import { Terrain } from "../world/terrain.ts";
import { type Input, type MoveWorld, newPlayer, playerOnGround, step } from "./move.ts";
import { walkRoute } from "./route.ts";

const input = (mz: number, yaw = 0, extra: Partial<Input> = {}): Input => ({
  seq: 0,
  mx: 0,
  mz,
  yaw,
  jump: false,
  run: false,
  ...extra,
});
const EAST = -Math.PI / 2; // yaw that faces +x

function world(shape?: (x: number, z: number) => number, size = 40): MoveWorld {
  const terrain = new Terrain(size, size, 0, 1);
  if (shape) terrain.shape(shape);
  return { terrain };
}

function run(w: MoveWorld, s = playerOnGround(w, 20, 20), i = input(1), seconds = 1) {
  for (let t = 0; t < seconds / SIM_DT; t++) step(w, s, i, SIM_DT);
  return s;
}

describe("movement", () => {
  it("falls onto the ground and walks north at walking speed", () => {
    const w = world();
    const s = run(w, newPlayer(20, 3, 20), input(0), 1);
    expect(s.y).toBe(0);
    expect(s.grounded).toBe(true);
    run(w, s, input(1), 1);
    expect(s.z).toBeCloseTo(20 - WALK_SPEED, 1);
    expect(s.x).toBeCloseTo(20, 6);
  });

  it("follows the ground up and down a walkable slope", () => {
    const w = world((x) => Math.max(0, x - 20) * 0.5); // about 27 degrees up from x = 20
    const s = run(w, playerOnGround(w, 15, 20), input(1, EAST), 3);
    expect(s.x).toBeGreaterThan(24);
    expect(s.y).toBeCloseTo(w.terrain.heightAt(s.x, s.z), 3);
    run(w, s, input(1, -EAST), 3); // back down, staying on the ground
    expect(s.grounded).toBe(true);
    expect(s.y).toBeCloseTo(0, 3);
  });

  it("is stopped by a cliff, but slides along it when walking at an angle", () => {
    const w = world((x) => (x > 25 ? 8 : 0));
    const s = run(w, playerOnGround(w, 20, 20), input(1, EAST), 3);
    expect(s.x).toBeLessThan(25.2);
    expect(s.y).toBe(0);
    const slide = run(w, playerOnGround(w, 24, 30), input(1, EAST / 2), 2); // north-east
    expect(slide.z).toBeLessThan(26);
    expect(slide.x).toBeLessThan(25.2);
  });

  it("steps down a drop of up to STEP_DOWN and falls off a higher one", () => {
    const low = world((x) => (x < 20 ? 0.5 : 0));
    const a = run(low, playerOnGround(low, 18, 20), input(1, EAST), 0.6);
    expect(a.grounded).toBe(true);
    const high = world((x) => (x < 20 ? 5 : 0));
    const b = playerOnGround(high, 18, 20);
    let airborne = false;
    for (let t = 0; t < 30; t++) {
      step(high, b, input(1, EAST), SIM_DT);
      airborne ||= !b.grounded;
    }
    expect(airborne).toBe(true);
    expect(b.y).toBe(0);
  });

  it("jumps about a metre", () => {
    const w = world();
    const s = playerOnGround(w, 20, 20);
    let top = 0;
    for (let t = 0; t < 40; t++) {
      step(w, s, input(0, 0, { jump: t === 0 }), SIM_DT);
      top = Math.max(top, s.y);
    }
    expect(top).toBeCloseTo((JUMP_SPEED * JUMP_SPEED) / (2 * GRAVITY), 0);
    expect(s.grounded).toBe(true);
  });

  it("can't climb a cliff by running and jumping at it", () => {
    const w = world((x) => Math.max(0, x - 25) * 3); // about 72 degrees from x = 25
    const s = playerOnGround(w, 20, 20);
    let top = 0;
    for (let t = 0; t < 10 / SIM_DT; t++) {
      step(w, s, input(1, EAST, { run: true, jump: true }), SIM_DT);
      top = Math.max(top, s.y);
    }
    expect(top).toBeLessThan(1.5); // no higher than one jump
    expect(s.x).toBeLessThan(26);
  });

  it("slides down ground too steep to stand on", () => {
    const w = world((x) => Math.max(0, x - 20) * 3);
    const s = playerOnGround(w, 24, 20); // 12 m up the slope
    let top = s.y;
    // Trying to jump all the way down: no jump is possible until the flat.
    for (let t = 0; t < 3 / SIM_DT && s.x > 20; t++) {
      step(w, s, input(0, 0, { jump: true }), SIM_DT);
      top = Math.max(top, s.y);
    }
    expect(top).toBeCloseTo(12, 0);
    for (let t = 0; t < 1 / SIM_DT; t++) step(w, s, input(0), SIM_DT);
    expect(s.y).toBe(0);
    expect(s.x).toBeLessThanOrEqual(20.01);
    expect(s.grounded).toBe(true);
  });

  it("stays on the map", () => {
    const w = world();
    const s = run(w, playerOnGround(w, 2, 2), input(1), 2);
    expect(s.z).toBeGreaterThan(0);
  });
});

describe("routes", () => {
  it("walks up a ramp onto a plateau that its cliffs block", () => {
    // An 8 m plateau over x, z 20..30, with a ramp up its south side from z = 40.
    const plateau = (x: number, z: number) => {
      const top = x >= 20 && x <= 30 && z >= 20 && z <= 30 ? 8 : 0;
      const ramp = x >= 23 && x <= 27 && z > 30 && z < 50 ? 8 * (1 - (z - 30) / 20) : 0;
      return Math.max(top, ramp);
    };
    const w = world(plateau, 60);
    const up = walkRoute(w, { x: 25, z: 55 }, [{ x: 25, z: 25 }]);
    expect(up.ok).toBe(true);
    expect(up.high).toBeCloseTo(8, 1);
    const cliff = walkRoute(w, { x: 10, z: 25 }, [{ x: 25, z: 25 }]);
    expect(cliff.ok).toBe(false);
    expect(cliff.problem).toMatch(/stuck/);
  });

  it("says when a point is off the map", () => {
    expect(walkRoute(world(), { x: 5, z: 5 }, [{ x: 50, z: 5 }]).problem).toMatch(/off the map/);
  });
});
