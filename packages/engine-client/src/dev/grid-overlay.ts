// Draws the 2 m cell grid on top of the terrain, following its slopes.
import { CELL, type Terrain } from "@eightway/engine-shared";
import * as THREE from "three";

export function gridOverlay(t: Terrain, lift = 0.03): THREE.LineSegments {
  const pts: number[] = [];
  const p = (ix: number, iz: number) => pts.push(ix * CELL, t.corner(ix, iz) + lift, iz * CELL);
  for (let iz = 0; iz <= t.depth; iz++) {
    for (let ix = 0; ix < t.width; ix++) {
      p(ix, iz);
      p(ix + 1, iz);
    }
  }
  for (let ix = 0; ix <= t.width; ix++) {
    for (let iz = 0; iz < t.depth; iz++) {
      p(ix, iz);
      p(ix, iz + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const m = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 });
  return new THREE.LineSegments(g, m);
}
