// Touch controls for phones and tablets: a thumbstick wherever your left thumb lands on
// the left half of the screen, drag anywhere on the right half to look, and buttons
// that press keys (jump, walk/fly), so the rest of the game needs nothing touch-specific.
import type { Keys } from "./keys.ts";
import type { Look } from "./look.ts";

/** -1 to 1 each way: x is right, y is forward. Zero when no thumb is on the stick. */
export interface Stick {
  x: number;
  y: number;
}

const STICK_RADIUS = 56; // CSS pixels for a full push
const LOOK_SPEED = 0.006; // radians per CSS pixel dragged

export interface TouchButton {
  label: string;
  key: string;
}

export class TouchControls {
  readonly stick: Stick = { x: 0, y: 0 };
  /** Becomes true the first time the screen is touched. */
  active = false;
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private looks = new Map<number, { x: number; y: number }>();
  private ring: HTMLElement;
  private knob: HTMLElement;
  private bar: HTMLElement;

  constructor(
    surface: HTMLElement,
    private look: Look,
    private keys: Keys,
    buttons: TouchButton[],
  ) {
    this.ring = el(
      "position:fixed;width:112px;height:112px;margin:-56px 0 0 -56px;border:2px solid #f2ead880;border-radius:50%;display:none;pointer-events:none",
    );
    this.knob = el(
      "position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;background:#f2ead860;border-radius:50%;display:none;pointer-events:none",
    );
    this.bar = el(
      "position:fixed;right:12px;bottom:calc(16px + env(safe-area-inset-bottom));display:none;flex-direction:column;gap:12px",
    );
    for (const b of buttons) this.bar.appendChild(this.button(b));
    document.body.append(this.ring, this.knob, this.bar);

    surface.addEventListener("pointerdown", (e) => this.down(e));
    window.addEventListener("pointermove", (e) => this.move(e));
    window.addEventListener("pointerup", (e) => this.up(e));
    window.addEventListener("pointercancel", (e) => this.up(e));
  }

  private down(e: PointerEvent) {
    if (e.pointerType !== "touch") return;
    if (!this.active) {
      this.active = true;
      this.bar.style.display = "flex";
    }
    if (e.clientX < innerWidth / 2 && this.stickId === null) {
      this.stickId = e.pointerId;
      this.stickOrigin = { x: e.clientX, y: e.clientY };
      for (const d of [this.ring, this.knob]) {
        d.style.display = "block";
        d.style.left = `${e.clientX}px`;
        d.style.top = `${e.clientY}px`;
      }
    } else {
      this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
  }

  private move(e: PointerEvent) {
    if (e.pointerId === this.stickId) {
      let dx = e.clientX - this.stickOrigin.x;
      let dy = e.clientY - this.stickOrigin.y;
      const len = Math.hypot(dx, dy);
      if (len > STICK_RADIUS) {
        dx = (dx / len) * STICK_RADIUS;
        dy = (dy / len) * STICK_RADIUS;
      }
      this.stick.x = dx / STICK_RADIUS;
      this.stick.y = -dy / STICK_RADIUS;
      this.knob.style.left = `${this.stickOrigin.x + dx}px`;
      this.knob.style.top = `${this.stickOrigin.y + dy}px`;
      return;
    }
    const last = this.looks.get(e.pointerId);
    if (!last) return;
    this.look.turn(-(e.clientX - last.x) * LOOK_SPEED, -(e.clientY - last.y) * LOOK_SPEED);
    this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  private up(e: PointerEvent) {
    if (e.pointerId === this.stickId) {
      this.stickId = null;
      this.stick.x = 0;
      this.stick.y = 0;
      this.ring.style.display = "none";
      this.knob.style.display = "none";
    }
    this.looks.delete(e.pointerId);
  }

  private button({ label, key }: TouchButton) {
    const b = el(
      "width:64px;height:64px;border-radius:50%;background:#00000055;border:2px solid #f2ead880;color:#f2ead8;display:flex;align-items:center;justify-content:center;font:12px ui-monospace,Menlo,monospace;touch-action:none",
    );
    b.textContent = label;
    b.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      this.keys.setHeld(key, true);
    });
    for (const end of ["pointerup", "pointercancel", "pointerleave"]) {
      b.addEventListener(end, () => this.keys.setHeld(key, false));
    }
    return b;
  }
}

function el(css: string) {
  const d = document.createElement("div");
  d.style.cssText = css;
  return d;
}
