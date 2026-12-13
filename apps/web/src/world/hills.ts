// A test landscape: rolling ground, a hill and a valley, so slopes in every direction
// are easy to find. A dev map, not part of the game; the map file is made from this
// with `bun run map generate hills`.
import { newMap, type WorldMap } from "@eightway/engine-shared";

const SIZE_M = 96;

export function hillsMap(): WorldMap {
  const m = newMap("hills", SIZE_M, SIZE_M);
  m.info.description = "Rolling ground with a hill and a valley.";
  m.info.spawn = { x: SIZE_M / 2, z: SIZE_M - 6, yaw: 0 };
  m.terrain.shape((x, z) => {
    const roll = 0.7 * Math.sin(x * 0.11 + 0.4) * Math.cos(z * 0.09) + 0.35 * Math.sin(x * 0.05 + z * 0.07 + 1.3);
    const hill = bump(x, z, 30, 34, 16, 8);
    const valley = -bump(x, z, 68, 52, 14, 3.5);
    return roll + hill + valley;
  });
  return m;
}

/** A smooth cosine bump of a given radius and height. */
function bump(x: number, z: number, cx: number, cz: number, r: number, h: number) {
  const d = Math.hypot(x - cx, z - cz);
  return d < r ? (h * (Math.cos((Math.PI * d) / r) + 1)) / 2 : 0;
}
