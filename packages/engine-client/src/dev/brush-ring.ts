// The outline of an edit brush, drawn on the ground: a circle or box that follows the
// terrain, with a cross at its centre. For the map editor.
import type { Terrain } from "@eightway/engine-shared";
import * as THREE from "three";

const SEGMENTS = 96;
const LIFT = 0.08; // above the ground, so it isn't hidden in it

export interface BrushShape {
  x: number;
  z: number;
  radius: number;
  radiusZ?: number;
  shape?: "circle" | "box";
}

export class BrushRing {
  readonly object: THREE.LineSegments;
  private positions = new Float32Array((SEGMENTS + 4) * 2 * 3);

  constructor(color = 0xffe066) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.object = new THREE.LineSegments(
      g,
      new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true }),
    );
    this.object.renderOrder = 10; // over the terrain
    this.object.frustumCulled = false;
    this.object.visible = false;
  }

  /** Redraw around b on the ground of t. */
  place(t: Terrain, b: BrushShape) {
    const rx = b.radius;
    const rz = b.radiusZ ?? b.radius;
    const point = (i: number): [number, number] => {
      const a = (i / SEGMENTS) * Math.PI * 2;
      if (b.shape === "box") {
        // Walk round the box's edge at an even pace.
        const f = (i / SEGMENTS) * 4;
        const side = Math.floor(f) % 4;
        const u = f - Math.floor(f);
        const corners: [number, number][] = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ];
        const [ax, az] = corners[side];
        const [bx, bz] = corners[(side + 1) % 4];
        return [b.x + (ax + (bx - ax) * u) * rx, b.z + (az + (bz - az) * u) * rz];
      }
      return [b.x + Math.cos(a) * rx, b.z + Math.sin(a) * rz];
    };
    const ground = (x: number, z: number) => {
      const h = t.heightAt(Math.min(Math.max(x, 0), t.sizeX), Math.min(Math.max(z, 0), t.sizeZ));
      return (Number.isNaN(h) ? 0 : h) + LIFT;
    };
    const p = this.positions;
    let k = 0;
    const put = (x: number, z: number) => {
      p[k++] = x;
      p[k++] = ground(x, z);
      p[k++] = z;
    };
    for (let i = 0; i < SEGMENTS; i++) {
      const [x0, z0] = point(i);
      const [x1, z1] = point(i + 1);
      put(x0, z0);
      put(x1, z1);
    }
    // A cross at the centre, a fifth of the size.
    const c = Math.min(rx, rz) * 0.2;
    put(b.x - c, b.z);
    put(b.x + c, b.z);
    put(b.x, b.z - c);
    put(b.x, b.z + c);
    const attr = this.object.geometry.getAttribute("position") as THREE.BufferAttribute;
    attr.needsUpdate = true;
    this.object.visible = true;
  }

  hide() {
    this.object.visible = false;
  }
}
