// Draws a Terrain: two flat-shaded triangles per cell, split along the same diagonal
// that Terrain.heightAt() uses, with world-space UVs so the texture keeps its scale.
// Each cell owns six vertices at a fixed place in the buffers, so an edit can rewrite
// just the cells it touched (updateTerrainGeometry).
import { Split, type Terrain } from "@eightway/engine-shared";
import * as THREE from "three";
import { TILE, texture } from "./textures.ts";

const VERTS_PER_CELL = 6;

export function terrainGeometry(t: Terrain): THREE.BufferGeometry {
  const n = t.width * t.depth * VERTS_PER_CELL;
  const g = new THREE.BufferGeometry();
  for (const [name, size] of [
    ["position", 3],
    ["normal", 3],
    ["uv", 2],
  ] as const) {
    const a = new THREE.BufferAttribute(new Float32Array(n * size), size);
    a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, a);
  }
  for (let cz = 0; cz < t.depth; cz++) for (let cx = 0; cx < t.width; cx++) writeCell(g, t, cx, cz);
  g.computeBoundingSphere();
  return g;
}

/**
 * Rewrite cells [cx0, cx1) x [cz0, cz1) after their heights or splits changed, and send
 * only those rows to the GPU.
 */
export function updateTerrainGeometry(
  g: THREE.BufferGeometry,
  t: Terrain,
  cx0: number,
  cz0: number,
  cx1: number,
  cz1: number,
) {
  const x0 = Math.max(0, cx0);
  const z0 = Math.max(0, cz0);
  const x1 = Math.min(t.width, cx1);
  const z1 = Math.min(t.depth, cz1);
  if (x1 <= x0 || z1 <= z0) return;
  for (let cz = z0; cz < z1; cz++) for (let cx = x0; cx < x1; cx++) writeCell(g, t, cx, cz);
  for (const name of ["position", "normal", "uv"]) {
    const a = g.getAttribute(name) as THREE.BufferAttribute;
    for (let cz = z0; cz < z1; cz++) {
      const first = (cz * t.width + x0) * VERTS_PER_CELL;
      a.addUpdateRange(first * a.itemSize, (x1 - x0) * VERTS_PER_CELL * a.itemSize);
    }
    a.needsUpdate = true;
  }
  g.computeBoundingSphere();
}

function writeCell(g: THREE.BufferGeometry, t: Terrain, cx: number, cz: number) {
  const pos = (g.getAttribute("position") as THREE.BufferAttribute).array as Float32Array;
  const nor = (g.getAttribute("normal") as THREE.BufferAttribute).array as Float32Array;
  const uv = (g.getAttribute("uv") as THREE.BufferAttribute).array as Float32Array;
  let v = (cz * t.width + cx) * VERTS_PER_CELL;
  const corner = (ix: number, iz: number): [number, number, number] => [
    ix * t.spacing,
    t.corner(ix, iz),
    iz * t.spacing,
  ];
  const p00 = corner(cx, cz);
  const p10 = corner(cx + 1, cz);
  const p01 = corner(cx, cz + 1);
  const p11 = corner(cx + 1, cz + 1);
  // Counter-clockwise seen from above, so faces point up.
  const tris =
    t.split(cx, cz) === Split.NwSe
      ? [
          [p00, p11, p10],
          [p00, p01, p11],
        ]
      : [
          [p00, p01, p10],
          [p10, p01, p11],
        ];
  for (const [a, b, c] of tris) {
    // Flat shading: one normal per triangle; (b - a) x (c - a) points up for this winding.
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const wx = c[0] - a[0];
    const wy = c[1] - a[1];
    const wz = c[2] - a[2];
    let nx = uy * wz - uz * wy;
    let ny = uz * wx - ux * wz;
    let nz = ux * wy - uy * wx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    for (const p of [a, b, c]) {
      pos.set(p, v * 3);
      nor[v * 3] = nx;
      nor[v * 3 + 1] = ny;
      nor[v * 3 + 2] = nz;
      uv[v * 2] = p[0] / TILE;
      uv[v * 2 + 1] = -p[2] / TILE;
      v++;
    }
  }
}

export function terrainMesh(t: Terrain, material = "grass"): THREE.Mesh {
  const mat = new THREE.MeshLambertMaterial({ map: texture(material), flatShading: true });
  return new THREE.Mesh(terrainGeometry(t), mat);
}
