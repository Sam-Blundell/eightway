// The editor's controls: plain HTML over the canvas. A dev tool, so it's built for
// clarity, not the game's look.

export const TOOLS = ["raise", "lower", "flatten", "smooth", "roughen"] as const;
export type Tool = (typeof TOOLS)[number];

export interface Settings {
  tool: Tool;
  radius: number;
  /** One slider, read per tool: metres per second (raise, lower), how hard (smooth), bump size (roughen). */
  strength: number;
  shape: "circle" | "box";
  falloff: "smooth" | "linear" | "none";
  /** Round heights to this, metres; 0 is off. */
  snap: number;
}

const STRENGTH_LABEL: Record<Tool, string> = {
  raise: "speed (m/s)",
  lower: "speed (m/s)",
  flatten: "(to the height where you start)",
  smooth: "strength",
  roughen: "bump size",
};

const RADIUS = { min: 0.5, max: 64 };
const STRENGTH = { min: 0.25, max: 8 };

export class EditorPanel {
  readonly settings: Settings = { tool: "raise", radius: 6, strength: 2, shape: "circle", falloff: "smooth", snap: 0 };
  private root: HTMLElement;
  private toolButtons: HTMLButtonElement[] = [];
  private radius: HTMLInputElement;
  private radiusOut: HTMLElement;
  private strength: HTMLInputElement;
  private strengthLabel: HTMLElement;
  private statusOut: HTMLElement;

  constructor(mapName: string, actions: { undo(): void; redo(): void; save(): void }) {
    const root = document.createElement("div");
    root.style.cssText =
      "position:fixed;top:12px;right:12px;width:230px;padding:10px;background:#101418e0;color:#f2ead8;font:12px ui-monospace,Menlo,monospace;border:1px solid #f2ead840;border-radius:6px;display:none;line-height:1.5";
    root.addEventListener("pointerdown", (e) => e.stopPropagation());
    root.addEventListener("keydown", (e) => e.stopPropagation()); // typing here isn't flying
    this.root = root;

    root.append(text(`editor · ${mapName}`, "font-weight:bold;margin-bottom:6px"));
    const tools = div("display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px");
    TOOLS.forEach((t, i) => {
      const b = button(`${i + 1} ${t}`, () => this.pickTool(i));
      this.toolButtons.push(b);
      tools.append(b);
    });
    root.append(tools);

    this.radiusOut = text("");
    this.radius = slider(RADIUS.min, RADIUS.max, this.settings.radius, (v) => this.set({ radius: v }));
    root.append(row("size", this.radiusOut), this.radius);
    this.strengthLabel = text("");
    this.strength = slider(STRENGTH.min, STRENGTH.max, this.settings.strength, (v) => this.set({ strength: v }));
    root.append(this.strengthLabel, this.strength);

    root.append(
      row(
        "shape",
        select(["circle", "box"], this.settings.shape, (v) => this.set({ shape: v as Settings["shape"] })),
      ),
      row(
        "edge",
        select(["smooth", "linear", "none"], this.settings.falloff, (v) =>
          this.set({ falloff: v as Settings["falloff"] }),
        ),
      ),
      row(
        "snap",
        select(["off", "0.25", "0.5", "1"], "off", (v) => this.set({ snap: v === "off" ? 0 : Number(v) })),
      ),
    );

    const actionsRow = div("display:flex;gap:4px;margin-top:8px");
    actionsRow.append(button("undo", actions.undo), button("redo", actions.redo), button("save", actions.save));
    root.append(actionsRow);
    this.statusOut = text("", "margin-top:6px;opacity:0.8");
    root.append(this.statusOut);
    root.append(
      text(
        "left drag paint · right drag look · WASD fly · wheel size · Shift+wheel strength · [ ] size · Ctrl+Z undo · Ctrl+Shift+Z redo · Ctrl+S save · E leave · V walk",
        "margin-top:6px;opacity:0.6;font-size:11px",
      ),
    );
    document.body.append(root);
    this.refresh();
  }

  set visible(on: boolean) {
    this.root.style.display = on ? "block" : "none";
  }

  pickTool(i: number) {
    if (TOOLS[i]) this.set({ tool: TOOLS[i] });
  }

  /** Step the size or strength up or down by about 10%. */
  nudge(what: "radius" | "strength", dir: number) {
    const range = what === "radius" ? RADIUS : STRENGTH;
    const next = this.settings[what] * (dir > 0 ? 1.1 : 1 / 1.1);
    this.set({ [what]: Math.min(range.max, Math.max(range.min, Math.round(next * 100) / 100)) });
  }

  status(line: string) {
    if (this.statusOut.textContent !== line) this.statusOut.textContent = line;
  }

  private set(change: Partial<Settings>) {
    Object.assign(this.settings, change);
    this.refresh();
  }

  private refresh() {
    const s = this.settings;
    this.toolButtons.forEach((b, i) => {
      b.style.background = TOOLS[i] === s.tool ? "#f2ead8" : "#2a3038";
      b.style.color = TOOLS[i] === s.tool ? "#101418" : "#f2ead8";
    });
    this.radius.value = String(s.radius);
    this.radiusOut.textContent = `${s.radius.toFixed(1)} m`;
    this.strength.value = String(s.strength);
    this.strength.disabled = s.tool === "flatten";
    this.strengthLabel.textContent = `${STRENGTH_LABEL[s.tool]}${s.tool === "flatten" ? "" : ` ${s.strength.toFixed(2)}`}`;
  }
}

function div(css: string) {
  const d = document.createElement("div");
  d.style.cssText = css;
  return d;
}

function text(t: string, css = "") {
  const d = div(css);
  d.textContent = t;
  return d;
}

function row(label: string, control: HTMLElement) {
  const r = div("display:flex;justify-content:space-between;align-items:center;margin:2px 0");
  r.append(text(label), control);
  return r;
}

function button(label: string, onClick: () => void) {
  const b = document.createElement("button");
  b.textContent = label;
  b.style.cssText =
    "font:inherit;padding:2px 6px;background:#2a3038;color:#f2ead8;border:1px solid #f2ead840;border-radius:3px;cursor:pointer";
  b.addEventListener("click", onClick);
  return b;
}

function slider(min: number, max: number, value: number, onInput: (v: number) => void) {
  const s = document.createElement("input");
  s.type = "range";
  s.min = String(min);
  s.max = String(max);
  s.step = "0.01";
  s.value = String(value);
  s.style.width = "100%";
  s.addEventListener("input", () => onInput(Number(s.value)));
  return s;
}

function select(options: string[], value: string, onChange: (v: string) => void) {
  const s = document.createElement("select");
  s.style.cssText = "font:inherit;background:#2a3038;color:#f2ead8;border:1px solid #f2ead840";
  for (const o of options) s.append(new Option(o, o, o === value, o === value));
  s.addEventListener("change", () => onChange(s.value));
  return s;
}
