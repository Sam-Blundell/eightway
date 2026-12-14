// Placeholder textures painted in code at 32 texels per metre. One texture repeat
// covers TILE metres. Swap for hand-painted images later without touching callers.
import { TEXELS_PER_METRE } from "@eightway/engine-shared";
import * as THREE from "three";

export const TILE = 2; // metres per texture repeat
const PX = TILE * TEXELS_PER_METRE; // 64 px

type Painter = (g: CanvasRenderingContext2D, rnd: () => number) => void;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const rgb = (r: number, g: number, b: number) =>
  `rgb(${Math.max(0, Math.min(255, r | 0))},${Math.max(0, Math.min(255, g | 0))},${Math.max(0, Math.min(255, b | 0))})`;

/** Per-pixel noise around a base colour. */
function speckle(g: CanvasRenderingContext2D, rnd: () => number, base: [number, number, number], amount: number) {
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      const n = (rnd() - 0.5) * amount;
      g.fillStyle = rgb(base[0] + n, base[1] + n, base[2] + n * 0.8);
      g.fillRect(x, y, 1, 1);
    }
  }
}

/** Staggered blocks with mortar between: stone walls, paving. */
function blocks(
  g: CanvasRenderingContext2D,
  rnd: () => number,
  bw: number,
  bh: number,
  base: [number, number, number],
  mortar: string,
  vary = 22,
) {
  g.fillStyle = mortar;
  g.fillRect(0, 0, PX, PX);
  for (let row = 0; row * bh < PX; row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let col = -1; col * bw < PX; col++) {
      const x = col * bw + off;
      const v = (rnd() - 0.5) * vary;
      for (let yy = 1; yy < bh; yy++) {
        for (let xx = 1; xx < bw; xx++) {
          const n = (rnd() - 0.5) * 10 + v;
          g.fillStyle = rgb(base[0] + n, base[1] + n, base[2] + n);
          g.fillRect((x + xx + PX) % PX, row * bh + yy, 1, 1);
        }
      }
    }
  }
}

const painters: Record<string, Painter> = {
  stone(g, r) {
    blocks(g, r, 16, 8, [128, 122, 112], "#56504a", 34);
  },
  grass(g, r) {
    speckle(g, r, [74, 112, 46], 26);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = r() < 0.5 ? "#5d8a3a" : "#3c5e25";
      g.fillRect((r() * PX) | 0, (r() * PX) | 0, 1, 2);
    }
    for (let i = 0; i < 6; i++) {
      g.fillStyle = r() < 0.5 ? "#d8c85a" : "#c9d0e0";
      g.fillRect((r() * PX) | 0, (r() * PX) | 0, 1, 1);
    }
  },
};

const cache = new Map<string, THREE.Texture>();

/** A tiling texture by id. Unknown ids get a magenta checkerboard so they're obvious. */
export function texture(id: string): THREE.Texture {
  const hit = cache.get(id);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = PX;
  canvas.height = PX;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const paint = painters[id];
  if (paint) {
    let seed = 7;
    for (const ch of id) seed = seed * 31 + ch.charCodeAt(0);
    paint(g, rng(seed));
  } else {
    for (let y = 0; y < PX; y += 8) {
      for (let x = 0; x < PX; x += 8) {
        g.fillStyle = (x + y) % 16 ? "#ff00ff" : "#200020";
        g.fillRect(x, y, 8, 8);
      }
    }
  }
  const t = new THREE.CanvasTexture(canvas);
  pixelate(t);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  cache.set(id, t);
  return t;
}

/** Crisp texels: nearest filtering, with nearest mipmaps to tame distant shimmer. */
export function pixelate(t: THREE.Texture) {
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapNearestFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
}
