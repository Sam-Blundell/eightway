// The map editor: a dev-only mode of the game page (E switches it on and off). Fly with
// WASD, look by dragging with the right mouse button, and paint the ground with the left.
// Brushes are the same edits as `bun run map`, logged in the same words, so a saved map's
// .changes.txt reads the same whichever was used. Only loaded by the local dev server
// (see main.ts); saving goes through the dev server to scripts/map-store.ts.
import { BrushRing, type Keys, type Look } from "@eightway/engine-client";
import {
  applyEdit,
  type Edit,
  type EditRecord,
  encodeMap,
  formatEdit,
  parseEdit,
  raycastTerrain,
  revertEdit,
  type WorldMap,
} from "@eightway/engine-shared";
import * as THREE from "three";
import { EditorPanel, type Settings } from "./panel.ts";

export interface EditorContext {
  mapName: string;
  map: WorldMap;
  canvas: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  scene: THREE.Scene;
  keys: Keys;
  look: Look;
  /** Redraw what depends on the terrain in cells [cx0, cx1) x [cz0, cz1). */
  terrainChanged(cx0: number, cz0: number, cx1: number, cz1: number): void;
  flash(message: string): void;
}

/** One press-drag-release of the mouse: the edits it made, in order, and how to undo them. */
interface Stroke {
  edits: Edit[];
  records: EditRecord[];
}

/** Seconds between dabs while the brush is held still. */
const REPEAT = 0.1;
const LOOK_SPEED = 0.005; // radians per pixel dragged with the right button

export class Editor {
  active = false;
  private ring = new BrushRing();
  private panel: EditorPanel;
  private mouse: { x: number; y: number } | null = null;
  private hit: { x: number; y: number; z: number } | null = null;
  private stroke: (Stroke & { lastX: number; lastZ: number; since: number; height: number; seed: number }) | null =
    null;
  private done: Stroke[] = [];
  private undone: Stroke[] = [];
  private looking: { x: number; y: number } | null = null;
  private saving = false;

  constructor(private ctx: EditorContext) {
    ctx.scene.add(this.ring.object);
    this.panel = new EditorPanel(ctx.mapName, {
      undo: () => this.undo(),
      redo: () => this.redo(),
      save: () => this.save(),
    });
    const c = ctx.canvas;
    c.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      this.mouse = { x: e.clientX, y: e.clientY };
      if (this.looking && this.active) {
        ctx.look.turn(-(e.clientX - this.looking.x) * LOOK_SPEED, -(e.clientY - this.looking.y) * LOOK_SPEED);
        this.looking = { x: e.clientX, y: e.clientY };
      }
    });
    c.addEventListener("pointerdown", (e) => {
      if (!this.active || e.pointerType !== "mouse") return;
      c.setPointerCapture(e.pointerId);
      if (e.button === 2) this.looking = { x: e.clientX, y: e.clientY };
      if (e.button === 0) this.beginStroke();
    });
    c.addEventListener("pointerup", (e) => {
      if (e.button === 2) this.looking = null;
      if (e.button === 0) this.endStroke();
    });
    c.addEventListener("pointerleave", () => {
      this.mouse = null;
    });
    c.addEventListener("contextmenu", (e) => {
      if (this.active) e.preventDefault();
    });
    c.addEventListener(
      "wheel",
      (e) => {
        if (!this.active) return;
        e.preventDefault();
        this.panel.nudge(e.shiftKey ? "strength" : "radius", e.deltaY < 0 ? 1 : -1);
      },
      { passive: false },
    );
    window.addEventListener("keydown", (e) => {
      if (!this.active) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.code === "KeyZ") {
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
      } else if (mod && e.code === "KeyY") {
        e.preventDefault();
        this.redo();
      } else if (mod && e.code === "KeyS") {
        e.preventDefault();
        this.save();
      } else if (!mod && /^Digit[1-5]$/.test(e.code)) {
        this.panel.pickTool(Number(e.code.slice(5)) - 1);
      } else if (!mod && e.code === "BracketLeft") this.panel.nudge("radius", -1);
      else if (!mod && e.code === "BracketRight") this.panel.nudge("radius", 1);
    });
    window.addEventListener("beforeunload", (e) => {
      if (this.done.length) e.preventDefault(); // unsaved edits: let the browser ask
    });
  }

  get unsaved() {
    return this.done.length;
  }

  setActive(on: boolean) {
    this.active = on;
    this.ctx.look.captureMouse = !on;
    if (on && document.pointerLockElement) document.exitPointerLock();
    this.panel.visible = on;
    if (!on) {
      this.ring.hide();
      this.endStroke();
    }
  }

  update(dt: number) {
    if (!this.active) return;
    this.hit = this.pick();
    const s = this.panel.settings;
    if (this.hit) this.ring.place(this.ctx.map.terrain, { ...this.hit, radius: s.radius, shape: s.shape });
    else this.ring.hide();
    const st = this.stroke;
    if (st && this.hit) {
      st.since += dt;
      const moved = Math.hypot(this.hit.x - st.lastX, this.hit.z - st.lastZ);
      // A dab each time the brush moves a quarter of its size, and over and over while it's
      // held still, except for roughen, which would just pile the same bumps on.
      const spacing = Math.max(0.25, s.radius * 0.25);
      if (moved >= spacing || (st.since >= REPEAT && s.tool !== "roughen")) this.dab(this.hit.x, this.hit.z);
    }
    this.panel.status(this.statusLine());
  }

  /** Lines for the HUD. */
  hudLines(): string[] {
    const h = this.hit;
    return [
      `editing ${this.ctx.mapName} · ${this.panel.settings.tool} · ${this.done.length ? `${this.done.length} unsaved strokes` : "saved"}`,
      h ? `cursor x ${h.x.toFixed(1)}  z ${h.z.toFixed(1)}  ground ${h.y.toFixed(2)} m` : "cursor off the ground",
      "left drag: paint · right drag: look · WASD fly · wheel size · Shift+wheel strength · 1-5 tools · E stop editing · V walk here",
    ];
  }

  private pick() {
    if (!this.mouse) return null;
    const r = this.ctx.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((this.mouse.x - r.left) / r.width) * 2 - 1,
      -((this.mouse.y - r.top) / r.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.ctx.camera);
    return raycastTerrain(this.ctx.map.terrain, ray.ray.origin, ray.ray.direction);
  }

  private beginStroke() {
    if (!this.hit) return;
    this.stroke = {
      edits: [],
      records: [],
      lastX: this.hit.x,
      lastZ: this.hit.z,
      since: 0,
      height: this.hit.y,
      seed: 1 + Math.floor(Math.random() * 9999),
    };
    this.dab(this.hit.x, this.hit.z);
  }

  private endStroke() {
    const st = this.stroke;
    this.stroke = null;
    if (st?.edits.length) {
      this.done.push({ edits: st.edits, records: st.records });
      this.undone = [];
    }
  }

  /** One application of the brush at (x, z), with numbers rounded as they'll be logged. */
  private dab(x: number, z: number) {
    const st = this.stroke;
    if (!st) return;
    st.lastX = x;
    st.lastZ = z;
    st.since = 0;
    const e = this.edit(this.panel.settings, x, z, st.height, st.seed);
    const record = applyEdit(this.ctx.map.terrain, e);
    if (!record) return;
    st.edits.push(e);
    st.records.push(record);
    this.redraw(record);
  }

  private edit(s: Settings, x: number, z: number, height: number, seed: number): Edit {
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const brush: Record<string, unknown> = { x: r2(x), z: r2(z), radius: r2(s.radius) };
    if (s.shape !== "circle") brush.shape = s.shape;
    if (s.falloff !== "smooth") brush.falloff = s.falloff;
    if (s.snap) brush.snap = s.snap;
    const amount = r2(s.strength * REPEAT); // raise/lower: strength is metres per second held
    switch (s.tool) {
      case "raise":
      case "lower":
        return parseEdit({ op: s.tool, ...brush, amount: Math.max(0.01, amount) });
      case "flatten":
        return parseEdit({ op: "flatten", ...brush, height: r2(height) });
      case "smooth":
        return parseEdit({ op: "smooth", ...brush, strength: r2(Math.min(1, s.strength / 8)) });
      case "roughen":
        return parseEdit({ op: "roughen", ...brush, amount: r2(s.strength / 4), seed });
    }
  }

  private redraw(r: EditRecord) {
    if (r.ix1 >= r.ix0) this.ctx.terrainChanged(r.ix0 - 3, r.iz0 - 3, r.ix1 + 3, r.iz1 + 3);
    const m = r.splitModes;
    if (m) this.ctx.terrainChanged(m.cx0 - 1, m.cz0 - 1, m.cx1 + 1, m.cz1 + 1);
  }

  private undo() {
    this.endStroke();
    const s = this.done.pop();
    if (!s) return this.ctx.flash("nothing to undo");
    for (let i = s.records.length - 1; i >= 0; i--) {
      revertEdit(this.ctx.map.terrain, s.records[i]);
      this.redraw(s.records[i]);
    }
    this.undone.push(s);
    this.ctx.flash(`undid a stroke of ${s.edits.length} edits`);
  }

  private redo() {
    const s = this.undone.pop();
    if (!s) return this.ctx.flash("nothing to redo");
    // Edits are exact, so making them again gives the same ground.
    s.records = [];
    for (const e of s.edits) {
      const r = applyEdit(this.ctx.map.terrain, e);
      if (r) {
        s.records.push(r);
        this.redraw(r);
      }
    }
    this.done.push(s);
    this.ctx.flash(`redid a stroke of ${s.edits.length} edits`);
  }

  private async save() {
    if (this.saving) return;
    this.endStroke();
    if (!this.done.length) return this.ctx.flash("nothing to save");
    this.saving = true;
    const lines = this.done.flatMap((s) => s.edits.map(formatEdit));
    try {
      const bytes = encodeMap(this.ctx.map);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const res = await fetch(`/__dev/maps/${this.ctx.mapName}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ map: btoa(binary), lines }),
      });
      const reply = (await res.json()) as { ok: boolean; file?: string; error?: string };
      if (!reply.ok) throw new Error(reply.error ?? `HTTP ${res.status}`);
      // What's saved is now the map's history; undo starts again from here.
      // (`bun run map undo` can still put back the whole save.)
      this.done = [];
      this.undone = [];
      this.ctx.flash(`saved ${reply.file}: ${lines.length} edits`);
    } catch (e) {
      this.ctx.flash(`couldn't save: ${(e as Error).message}`);
    } finally {
      this.saving = false;
    }
  }

  private statusLine() {
    const n = this.done.length;
    return `${n ? `${n} unsaved stroke${n === 1 ? "" : "s"}` : "no unsaved changes"}${this.undone.length ? ` · ${this.undone.length} to redo` : ""}`;
  }
}
