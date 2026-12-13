// Draws a Terrain: two flat-shaded triangles per cell, split along the same diagonal
// that Terrain.heightAt() uses, with world-space UVs so the texture keeps its scale.
import { Split, type Terrain } from "@eightway/engine-shared";
import * as THREE from "three";
import { TILE, texture } from "./textures.ts";

export function terrainGeometry(t: Terrain): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const vert = (ix: number, iz: number) => {
    const x = ix * t.spacing;
    const z = iz * t.spacing;
    pos.push(x, t.corner(ix, iz), z);
    uv.push(x / TILE, -z / TILE);
  };
  for (let cz = 0; cz < t.depth; cz++) {
    for (let cx = 0; cx < t.width; cx++) {
      // Counter-clockwise seen from above, so faces point up.
      if (t.split(cx, cz) === Split.NwSe) {
        vert(cx, cz);
        vert(cx + 1, cz + 1);
        vert(cx + 1, cz);
        vert(cx, cz);
        vert(cx, cz + 1);
        vert(cx + 1, cz + 1);
      } else {
        vert(cx, cz);
        vert(cx, cz + 1);
        vert(cx + 1, cz);
        vert(cx + 1, cz);
        vert(cx, cz + 1);
        vert(cx + 1, cz + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); // non-indexed, so every triangle is flat: the faceted look
  return g;
}

export function terrainMesh(t: Terrain, material = "grass"): THREE.Mesh {
  const mat = new THREE.MeshLambertMaterial({ map: texture(material), flatShading: true });
  return new THREE.Mesh(terrainGeometry(t), mat);
}
