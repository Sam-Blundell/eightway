// The wall round the edge of a map. It follows the ground along each edge, standing
// BOUNDARY_WALL_HEIGHT above it and BOUNDARY_WALL_THICKNESS thick, outside the map so
// it takes no room from it. Movement already stops players at the edge (physics/move.ts);
// this makes the edge visible.
import { BOUNDARY_WALL_HEIGHT, BOUNDARY_WALL_THICKNESS, type Terrain } from "@eightway/engine-shared";
import * as THREE from "three";
import { TILE, texture } from "./textures.ts";

/** How far below the ground the wall starts, so no gap shows at its foot. */
const FOOTING = 1;

export function boundaryWallGeometry(t: Terrain): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const s = t.spacing;
  const T = BOUNDARY_WALL_THICKNESS;
  const H = BOUNDARY_WALL_HEIGHT;

  // A quad from four [x, y, z] points, with UVs from distance along the edge (u) and height (v).
  const quad = (a: number[], b: number[], c: number[], d: number[], ua: number, ub: number) => {
    for (const [p, u] of [
      [a, ua],
      [b, ub],
      [c, ub],
      [a, ua],
      [c, ub],
      [d, ua],
    ] as const) {
      pos.push(p[0], p[1], p[2]);
      uv.push(u / TILE, p[1] / TILE);
    }
  };

  // One edge: n corners along it, each at (x, z) with ground height h; (ox, oz) points outward.
  const edge = (n: number, at: (i: number) => [number, number, number], ox: number, oz: number) => {
    for (let i = 0; i < n; i++) {
      const [x0, z0, h0] = at(i);
      const [x1, z1, h1] = at(i + 1);
      const u0 = i * s;
      const u1 = (i + 1) * s;
      const lo0 = h0 - FOOTING;
      const lo1 = h1 - FOOTING;
      const hi0 = h0 + H;
      const hi1 = h1 + H;
      // Inner face, top, outer face.
      quad([x0, lo0, z0], [x1, lo1, z1], [x1, hi1, z1], [x0, hi0, z0], u0, u1);
      quad([x0, hi0, z0], [x1, hi1, z1], [x1 + ox * T, hi1, z1 + oz * T], [x0 + ox * T, hi0, z0 + oz * T], u0, u1);
      quad(
        [x0 + ox * T, lo0, z0 + oz * T],
        [x1 + ox * T, lo1, z1 + oz * T],
        [x1 + ox * T, hi1, z1 + oz * T],
        [x0 + ox * T, hi0, z0 + oz * T],
        u0,
        u1,
      );
    }
  };
  const W = t.width;
  const D = t.depth;
  edge(W, (i) => [i * s, 0, t.corner(i, 0)], 0, -1); // north
  edge(W, (i) => [i * s, D * s, t.corner(i, D)], 0, 1); // south
  edge(D, (i) => [0, i * s, t.corner(0, i)], -1, 0); // west
  edge(D, (i) => [W * s, i * s, t.corner(W, i)], 1, 0); // east

  // Fill the four outside corners, at the height of the corner they meet.
  for (const [cx, cz, ox, oz] of [
    [0, 0, -1, -1],
    [W, 0, 1, -1],
    [0, D, -1, 1],
    [W, D, 1, 1],
  ]) {
    const x = cx * s;
    const z = cz * s;
    const h = t.corner(cx, cz);
    const x2 = x + ox * T;
    const z2 = z + oz * T;
    quad([x, h + H, z], [x2, h + H, z], [x2, h + H, z2], [x, h + H, z2], 0, T);
    quad([x2, h - FOOTING, z], [x2, h - FOOTING, z2], [x2, h + H, z2], [x2, h + H, z], 0, T);
    quad([x, h - FOOTING, z2], [x2, h - FOOTING, z2], [x2, h + H, z2], [x, h + H, z2], 0, T);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export function boundaryWall(t: Terrain, material = "stone"): THREE.Mesh {
  // Both sides drawn: the faces are wound in different directions on different edges.
  const mat = new THREE.MeshLambertMaterial({ map: texture(material), flatShading: true, side: THREE.DoubleSide });
  return new THREE.Mesh(boundaryWallGeometry(t), mat);
}
