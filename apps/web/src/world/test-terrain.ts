// A test landscape for checkpoint 1: rolling ground, a hill and a valley, so slopes in
// every direction are easy to find. Not part of the game; replaced by real maps later.
import { Terrain } from "@eightway/engine-shared";

export const TEST_SIZE_M = 96;

export function testTerrain(spacing = 2): Terrain {
  const n = Math.round(TEST_SIZE_M / spacing);
  const t = new Terrain(n, n, 0, spacing);
  t.shape((x, z) => {
    const roll = 0.7 * Math.sin(x * 0.11 + 0.4) * Math.cos(z * 0.09) + 0.35 * Math.sin(x * 0.05 + z * 0.07 + 1.3);
    const hill = bump(x, z, 30, 34, 16, 8);
    const valley = -bump(x, z, 68, 52, 14, 3.5);
    return roll + hill + valley;
  });
  return t;
}

/** A smooth cosine bump of a given radius and height. */
function bump(x: number, z: number, cx: number, cz: number, r: number, h: number) {
  const d = Math.hypot(x - cx, z - cz);
  return d < r ? (h * (Math.cos((Math.PI * d) / r) + 1)) / 2 : 0;
}
