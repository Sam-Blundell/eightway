// Renders at a low internal resolution (180 or 270 lines) and lets the browser scale it
// up with nearest-neighbour filtering (the canvas needs `image-rendering: pixelated`).
import * as THREE from "three";

export const RESOLUTIONS = [180, 270] as const;

export class LowResView {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  private lines: number = RESOLUTIONS[0];

  /** Field of view across the screen's shorter side, in degrees. */
  constructor(
    canvas: HTMLCanvasElement,
    private fov = 68,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(1);
    this.camera = new THREE.PerspectiveCamera(fov, 16 / 9, 0.05, 250);
    this.camera.rotation.order = "YXZ"; // yaw, then pitch: first-person style
    window.addEventListener("resize", () => this.resize());
    this.resize();
  }

  /** Resolution across the shorter side, in pixels: vertical on a wide screen, horizontal on a phone held upright. */
  get resolution() {
    return this.lines;
  }
  set resolution(lines: number) {
    this.lines = lines;
    this.resize();
  }
  get width() {
    return this.size().w;
  }
  get height() {
    return this.size().h;
  }

  private size() {
    const aspect = this.camera.aspect;
    return aspect >= 1
      ? { w: Math.round(this.lines * aspect), h: this.lines }
      : { w: this.lines, h: Math.round(this.lines / aspect) };
  }

  resize() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.camera.aspect = aspect;
    // Upright, the field of view applies across the width, so the view isn't a keyhole.
    const half = (this.fov * Math.PI) / 360;
    this.camera.fov = aspect >= 1 ? this.fov : (Math.atan(Math.tan(half) / aspect) * 360) / Math.PI;
    this.camera.updateProjectionMatrix();
    const { w, h } = this.size();
    this.renderer.setSize(w, h, false);
  }

  render(scene: THREE.Scene) {
    this.renderer.render(scene, this.camera);
  }

  /** What the last render cost: draw calls and triangles, plus what's held on the GPU. */
  stats() {
    const { render, memory } = this.renderer.info;
    return {
      calls: render.calls,
      triangles: render.triangles,
      geometries: memory.geometries,
      textures: memory.textures,
    };
  }
}
