// Walking: the keyboard and Look become an Input each simulation tick, and the shared
// step() moves the player, exactly as the server will. Ticks are fixed (SIM_DT); the
// camera is drawn between the last two, so it stays smooth at any frame rate.
import { EYE_HEIGHT, type Input, type MoveWorld, type PlayerState, SIM_DT, step } from "@eightway/engine-shared";
import type * as THREE from "three";
import type { Keys } from "../input/keys.ts";
import type { Look } from "../input/look.ts";
import type { Stick } from "../input/touch.ts";

export class Walker {
  state: PlayerState;
  private prev: PlayerState;
  private acc = 0;
  private seq = 0;

  constructor(
    private camera: THREE.PerspectiveCamera,
    private look: Look,
    private keys: Keys,
    private world: MoveWorld,
    start: PlayerState,
    private stick: Stick = { x: 0, y: 0 },
  ) {
    this.state = { ...start };
    this.prev = { ...start };
    keys.took("Space"); // forget presses from before walking started
  }

  /** The next tick's intent, from what's held right now. */
  input(): Input {
    const k = this.keys;
    return {
      seq: ++this.seq,
      mx: clamp((k.down("KeyD") ? 1 : 0) - (k.down("KeyA") ? 1 : 0) + this.stick.x),
      mz: clamp((k.down("KeyW") ? 1 : 0) - (k.down("KeyS") ? 1 : 0) + this.stick.y),
      yaw: this.look.yaw,
      // A tap shorter than a tick still counts.
      jump: k.took("Space") || k.down("Space"),
      run: k.down("ShiftLeft") || k.down("ShiftRight"),
    };
  }

  update(dt: number) {
    this.acc = Math.min(this.acc + dt, SIM_DT * 5); // don't spiral after a long pause
    while (this.acc >= SIM_DT) {
      this.prev = { ...this.state };
      step(this.world, this.state, this.input(), SIM_DT);
      this.acc -= SIM_DT;
    }
    const f = this.acc / SIM_DT;
    const lerp = (a: number, b: number) => a + (b - a) * f;
    this.camera.position.set(
      lerp(this.prev.x, this.state.x),
      lerp(this.prev.y, this.state.y) + EYE_HEIGHT,
      lerp(this.prev.z, this.state.z),
    );
    this.camera.rotation.set(this.look.pitch, this.look.yaw, 0);
  }
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v));
