// Small shape helpers shared by map generators and edit brushes.

export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** 0 below 0, 1 above 1, an S-curve between. */
export const smoothstep = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

/**
 * Smooth random values in [0, 1), one feature per unit. Integer hashing only, so every
 * machine makes the same ground from the same seed.
 */
export function valueNoise(x: number, z: number, seed = 0) {
  const hash = (i: number, j: number) => {
    let h = (i * 374761393 + j * 668265263 + seed * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const u = smoothstep(x - xi);
  const v = smoothstep(z - zi);
  const a = hash(xi, zi);
  const b = hash(xi + 1, zi);
  const c = hash(xi, zi + 1);
  const d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
