// A free-flying camera for looking around before there's any walking: no collision,
// no gravity. Click to capture the mouse. WASD move, Space up, C down, Shift for speed.
import type * as THREE from "three";
import type { Keys } from "./keys.ts";

export interface View {
  x: number;
  y: number;
  z: number;
  yaw: number; // radians, 0 = looking north (-z)
  pitch: number; // radians, + = looking up
}

export class FlyCamera {
  view: View;
  speed = 8; // m/s
  private sensitivity = 0.0024;

  constructor(
    private camera: THREE.PerspectiveCamera,
    private canvas: HTMLCanvasElement,
    private keys: Keys,
    start: View,
  ) {
    this.view = { ...start };
    canvas.addEventListener("click", () => {
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
    });
    window.addEventListener("mousemove", (e) => {
      if (document.pointerLockElement !== canvas) return;
      this.view.yaw -= e.movementX * this.sensitivity;
      this.view.pitch -= e.movementY * this.sensitivity;
      this.clampPitch();
    });
    this.apply();
  }

  get locked() {
    return document.pointerLockElement === this.canvas;
  }

  private clampPitch() {
    const lim = Math.PI / 2 - 0.01;
    this.view.pitch = Math.max(-lim, Math.min(lim, this.view.pitch));
  }

  update(dt: number) {
    const k = this.keys;
    const v = this.view;
    // Arrow keys look around too, for trackpads and testing.
    v.yaw += ((k.down("ArrowLeft") ? 1 : 0) - (k.down("ArrowRight") ? 1 : 0)) * 2 * dt;
    v.pitch += ((k.down("ArrowUp") ? 1 : 0) - (k.down("ArrowDown") ? 1 : 0)) * 1.5 * dt;
    this.clampPitch();
    const fwd = (k.down("KeyW") ? 1 : 0) - (k.down("KeyS") ? 1 : 0);
    const side = (k.down("KeyD") ? 1 : 0) - (k.down("KeyA") ? 1 : 0);
    const up = (k.down("Space") ? 1 : 0) - (k.down("KeyC") ? 1 : 0);
    const s = this.speed * (k.down("ShiftLeft") || k.down("ShiftRight") ? 3 : 1) * dt;
    // Forward follows where you look, including up and down.
    const cp = Math.cos(v.pitch);
    v.x += (-Math.sin(v.yaw) * cp * fwd + Math.cos(v.yaw) * side) * s;
    v.z += (-Math.cos(v.yaw) * cp * fwd - Math.sin(v.yaw) * side) * s;
    v.y += (Math.sin(v.pitch) * fwd + up) * s;
    this.apply();
  }

  private apply() {
    this.camera.position.set(this.view.x, this.view.y, this.view.z);
    this.camera.rotation.set(this.view.pitch, this.view.yaw, 0);
  }
}
