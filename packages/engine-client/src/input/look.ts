// Where the player is looking: the mouse while it's captured (click the canvas), or the
// arrow keys. Shared by the fly camera and walking, so switching keeps your view.
import type { Keys } from "./keys.ts";

export class Look {
  /** Radians; 0 looks north (-z), positive turns left (west). */
  yaw: number;
  /** Radians; positive looks up. */
  pitch: number;
  sensitivity = 0.0024;

  constructor(
    private canvas: HTMLCanvasElement,
    private keys: Keys,
    yaw = 0,
    pitch = 0,
  ) {
    this.yaw = yaw;
    this.pitch = pitch;
    canvas.addEventListener("click", () => {
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
    });
    window.addEventListener("mousemove", (e) => {
      if (!this.locked) return;
      this.yaw -= e.movementX * this.sensitivity;
      this.pitch -= e.movementY * this.sensitivity;
      this.clampPitch();
    });
  }

  get locked() {
    return document.pointerLockElement === this.canvas;
  }

  /** Arrow keys turn and look up and down, for trackpads and testing. */
  update(dt: number) {
    const k = this.keys;
    this.yaw += ((k.down("ArrowLeft") ? 1 : 0) - (k.down("ArrowRight") ? 1 : 0)) * 2 * dt;
    this.pitch += ((k.down("ArrowUp") ? 1 : 0) - (k.down("ArrowDown") ? 1 : 0)) * 1.5 * dt;
    this.clampPitch();
  }

  private clampPitch() {
    const lim = Math.PI / 2 - 0.01;
    this.pitch = Math.max(-lim, Math.min(lim, this.pitch));
  }
}
