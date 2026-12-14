// Where a ray first meets the ground: for picking with the mouse, and later for aiming.
import type { Terrain } from "./terrain.ts";

export interface RayHit {
  x: number;
  y: number;
  z: number;
  /** Distance along the ray, metres. */
  distance: number;
}

/**
 * March along the ray in small steps until it goes below the ground, then narrow the
 * crossing down. dir needn't be normalised. Null if it never meets the ground within
 * maxDistance, or only off the terrain.
 */
export function raycastTerrain(
  t: Terrain,
  origin: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
  maxDistance = 500,
): RayHit | null {
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (len === 0) return null;
  const dx = dir.x / len;
  const dy = dir.y / len;
  const dz = dir.z / len;
  // Above ground at d? Off the terrain counts as above, so rays can come in from outside.
  const above = (d: number) => {
    const h = t.heightAt(origin.x + dx * d, origin.z + dz * d);
    return Number.isNaN(h) || origin.y + dy * d > h;
  };
  const stepSize = t.spacing / 4;
  let prev = 0;
  if (!above(0)) return null;
  for (let d = stepSize; d <= maxDistance; d += stepSize) {
    if (above(d)) {
      prev = d;
      continue;
    }
    // Crossed between prev and d: halve the gap until it's tiny.
    let lo = prev;
    let hi = d;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (above(mid)) lo = mid;
      else hi = mid;
    }
    const x = origin.x + dx * hi;
    const z = origin.z + dz * hi;
    return { x, y: t.heightAt(x, z), z, distance: hi };
  }
  return null;
}
