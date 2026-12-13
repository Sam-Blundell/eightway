// A small text overlay for dev information. Lines are set each frame; drawing is throttled.
export class Hud {
  private el: HTMLElement;
  private lines: string[] = [];
  private flashText = "";
  private flashUntil = 0;
  private last = 0;
  visible = true;

  constructor(parent: HTMLElement = document.body) {
    this.el = document.createElement("div");
    this.el.style.cssText =
      "position:fixed;left:10px;top:8px;pointer-events:none;color:#f2ead8;font:12px/1.45 ui-monospace,Menlo,monospace;text-shadow:1px 1px 0 #000;white-space:pre";
    parent.appendChild(this.el);
  }

  set(lines: string[]) {
    this.lines = lines;
  }

  /** Show a message for a couple of seconds. */
  flash(text: string, ms = 2200) {
    this.flashText = text;
    this.flashUntil = performance.now() + ms;
  }

  draw(now: number) {
    if (now - this.last < 150) return;
    this.last = now;
    const flash = now < this.flashUntil ? `\n\n${this.flashText}` : "";
    this.el.textContent = this.visible ? this.lines.join("\n") + flash : flash.trim();
  }
}
