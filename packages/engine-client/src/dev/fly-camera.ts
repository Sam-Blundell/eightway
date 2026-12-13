// A free-flying camera for looking around: no collision, no gravity.
// WASD move, Space up, C down, Shift for speed. Looking comes from a shared Look.
import type * as THREE from "three";
import type { Keys } from "../input/keys.ts";
import type { Look } from "../input/look.ts";
import type { Stick } from "../input/touch.ts";

export interface View {
  x: number;
  y: number;
  z: number;
  yaw: number; // radians, 0 = looking north (-z)
  pitch: number; // radians, + = looking up
}

export class FlyCamera {
  x: number;
  y: number;
  z: number;
  speed = 8; // m/s

  constructor(
    private camera: THREE.PerspectiveCamera,
    private look: Look,
    private keys: Keys,
    start: { x: number; y: number; z: number },
    private stick: Stick = { x: 0, y: 0 },
  ) {
    this.x = start.x;
    this.y = start.y;
    this.z = start.z;
    this.apply();
  }

  get view(): View {
    return { x: this.x, y: this.y, z: this.z, yaw: this.look.yaw, pitch: this.look.pitch };
  }

  update(dt: number) {
    const k = this.keys;
    const { yaw, pitch } = this.look;
    const fwd = Math.max(-1, Math.min(1, (k.down("KeyW") ? 1 : 0) - (k.down("KeyS") ? 1 : 0) + this.stick.y));
    const side = Math.max(-1, Math.min(1, (k.down("KeyD") ? 1 : 0) - (k.down("KeyA") ? 1 : 0) + this.stick.x));
    const up = (k.down("Space") ? 1 : 0) - (k.down("KeyC") ? 1 : 0);
    const s = this.speed * (k.down("ShiftLeft") || k.down("ShiftRight") ? 3 : 1) * dt;
    // Forward follows where you look, including up and down.
    const cp = Math.cos(pitch);
    this.x += (-Math.sin(yaw) * cp * fwd + Math.cos(yaw) * side) * s;
    this.z += (-Math.cos(yaw) * cp * fwd - Math.sin(yaw) * side) * s;
    this.y += (Math.sin(pitch) * fwd + up) * s;
    this.apply();
  }

  private apply() {
    this.camera.position.set(this.x, this.y, this.z);
    this.camera.rotation.set(this.look.pitch, this.look.yaw, 0);
  }
}
