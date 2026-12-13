// Draws grids on top of the terrain, following its slopes: the 2 m building grid
// (bright) and, when terrain is finer, the terrain's own corners (faint).
import { CELL, type Terrain } from "@eightway/engine-shared";
import * as THREE from "three";

function lines(t: Terrain, every: number, lift: number, opacity: number): THREE.LineSegments {
  const pts: number[] = [];
  const p = (ix: number, iz: number) => pts.push(ix * t.spacing, t.corner(ix, iz) + lift, iz * t.spacing);
  for (let iz = 0; iz <= t.depth; iz += every) {
    for (let ix = 0; ix < t.width; ix++) {
      p(ix, iz);
      p(ix + 1, iz);
    }
  }
  for (let ix = 0; ix <= t.width; ix += every) {
    for (let iz = 0; iz < t.depth; iz++) {
      p(ix, iz);
      p(ix, iz + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity }));
}

export function gridOverlay(t: Terrain, lift = 0.03): THREE.Group {
  const group = new THREE.Group();
  const every = Math.max(1, Math.round(CELL / t.spacing));
  group.add(lines(t, every, lift, 0.45));
  if (every > 1) group.add(lines(t, 1, lift, 0.12));
  return group;
}
