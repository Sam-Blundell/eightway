// Player movement: the one rule, run identically on the client (prediction) and the
// server (authority). For now the world is only terrain; pieces add 2D collision
// filtered by height ranges when they arrive.
import {
  GRAVITY,
  JUMP_SPEED,
  PLAYER_RADIUS,
  RUN_SPEED,
  SLIDE_SPEED,
  STEP_DOWN,
  STEP_UP,
  WALK_SPEED,
  WALKABLE_SLOPE,
} from "../units.ts";
import type { Terrain } from "../world/terrain.ts";

/** What movement collides with. */
export interface MoveWorld {
  terrain: Terrain;
}

export interface PlayerState {
  x: number;
  y: number; // feet
  z: number;
  vy: number;
  yaw: number;
  grounded: boolean;
  moving: boolean;
}

/** One tick of player intent. mx and mz are -1 to 1 in the player's own frame (mz = forward). */
export interface Input {
  seq: number;
  mx: number;
  mz: number;
  yaw: number;
  jump: boolean;
  run: boolean;
}

export const newPlayer = (x: number, y: number, z: number, yaw = 0): PlayerState => ({
  x,
  y,
  z,
  vy: 0,
  yaw,
  grounded: false,
  moving: false,
});

/** A player standing on the ground at (x, z). */
export function playerOnGround(world: MoveWorld, x: number, z: number, yaw = 0): PlayerState {
  const s = newPlayer(x, world.terrain.heightAt(x, z) || 0, z, yaw);
  s.grounded = true;
  return s;
}

/** World direction for an input. Forward is -z (north) when yaw = 0, as for the camera. */
export function moveVector(yaw: number, mx: number, mz: number) {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  let x = fx * mz + rx * mx;
  let z = fz * mz + rz * mx;
  const len = Math.hypot(x, z);
  if (len > 1) {
    x /= len;
    z /= len;
  }
  return { x, z };
}

/**
 * Does moving from (px, pz) to (x, z) at feet height y run into terrain? It does when
 * the ground there is above a step, or the climb is steeper than WALKABLE_SLOPE.
 */
function terrainBlocks(world: MoveWorld, px: number, pz: number, x: number, z: number, y: number) {
  const t = world.terrain;
  const ground = t.heightAt(x, z);
  if (Number.isNaN(ground)) return true; // off the map
  if (ground > y + STEP_UP) return true;
  const prev = t.heightAt(px, pz);
  const from = Number.isNaN(prev) ? y : Math.max(prev, y);
  const rise = ground - from;
  const run = Math.hypot(x - px, z - pz);
  return rise > 0.02 && run > 1e-6 && rise / run > WALKABLE_SLOPE;
}

/** Advance one player by one tick. Mutates and returns the state. */
export function step(world: MoveWorld, s: PlayerState, input: Input, dt: number): PlayerState {
  const t = world.terrain;
  s.yaw = input.yaw;

  // Horizontal: in short sub-steps, so slopes are judged over small distances and fast
  // movement can't skip through anything.
  const mv = moveVector(input.yaw, input.mx, input.mz);
  const speed = input.run ? RUN_SPEED : WALK_SPEED;
  const dx = mv.x * speed * dt;
  const dz = mv.z * speed * dt;
  s.moving = Math.abs(dx) + Math.abs(dz) > 1e-5;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.1));
  const startX = s.x;
  const startZ = s.z;
  for (let i = 0; i < n; i++) {
    const px = s.x;
    const pz = s.z;
    // Keep the body on the map. The boundary wall will make this visible.
    s.x = Math.min(Math.max(s.x + dx / n, PLAYER_RADIUS), t.sizeX - PLAYER_RADIUS);
    s.z = Math.min(Math.max(s.z + dz / n, PLAYER_RADIUS), t.sizeZ - PLAYER_RADIUS);
    if (terrainBlocks(world, px, pz, s.x, s.z, s.y)) {
      // Slide along whichever axis is free, else stop.
      if (!terrainBlocks(world, px, pz, s.x, pz, s.y)) s.z = pz;
      else if (!terrainBlocks(world, px, pz, px, s.z, s.y)) s.x = px;
      else {
        s.x = px;
        s.z = pz;
      }
    }
  }

  // Vertical.
  const moved = Math.hypot(s.x - startX, s.z - startZ);
  const ground = t.heightAt(s.x, s.z);
  const wasGrounded = s.grounded;
  if (wasGrounded && input.jump && !tooSteep(t, s.x, s.z)) {
    s.vy = JUMP_SPEED;
    s.grounded = false;
  }
  s.vy -= GRAVITY * dt;
  const next = s.y + s.vy * dt;
  if (s.vy <= 0 && next <= ground) {
    s.y = ground; // landed, or walking up a slope
    s.vy = 0;
    s.grounded = true;
  } else if (s.vy <= 0 && wasGrounded && s.y - ground <= Math.min(STEP_DOWN, moved * WALKABLE_SLOPE + 0.05)) {
    // Walking down a slope or a small step: stay on the ground rather than skipping off.
    // Anything steeper than you could walk up, you fall down.
    s.y = ground;
    s.vy = 0;
    s.grounded = true;
  } else {
    s.y = next;
    s.grounded = false;
  }

  // Ground steeper than you could walk up can't be stood on: you slide down it and can't
  // jump off it. Without this, jumping at a slope lands you partway up, ready to jump again.
  if (s.grounded && tooSteep(t, s.x, s.z)) {
    const g = t.slopeAt(s.x, s.z);
    const d = (SLIDE_SPEED * dt) / Math.hypot(g.x, g.z);
    s.grounded = false;
    s.x = Math.min(Math.max(s.x - g.x * d, PLAYER_RADIUS), t.sizeX - PLAYER_RADIUS);
    s.z = Math.min(Math.max(s.z - g.z * d, PLAYER_RADIUS), t.sizeZ - PLAYER_RADIUS);
    s.y = Math.min(s.y, t.heightAt(s.x, s.z));
  }
  return s;
}

function tooSteep(t: Terrain, x: number, z: number) {
  const g = t.slopeAt(x, z);
  return Math.hypot(g.x, g.z) > WALKABLE_SLOPE;
}
