// Minimal keyboard state for dev tools: what's held, and one-shot presses.
export class Keys {
  private held = new Set<string>();
  private pressed = new Set<string>();

  constructor(target: Window = window) {
    target.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      this.held.add(e.code);
      this.pressed.add(e.code);
      if (e.code === "Space") e.preventDefault();
    });
    target.addEventListener("keyup", (e) => this.held.delete(e.code));
    target.addEventListener("blur", () => this.held.clear());
  }

  down(code: string) {
    return this.held.has(code);
  }

  /** Hold or release a key from somewhere other than the keyboard, e.g. a touch button. */
  setHeld(code: string, on: boolean) {
    if (on && !this.held.has(code)) this.pressed.add(code);
    if (on) this.held.add(code);
    else this.held.delete(code);
  }

  /** True once per press. */
  took(code: string) {
    return this.pressed.delete(code);
  }
}
