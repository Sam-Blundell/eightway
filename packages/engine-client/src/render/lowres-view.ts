// Renders at a low internal resolution (180 or 270 lines) and lets the browser scale it
// up with nearest-neighbour filtering (the canvas needs `image-rendering: pixelated`).
import * as THREE from "three";

export const RESOLUTIONS = [180, 270] as const;

export class LowResView {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  private lines: number = RESOLUTIONS[0];

  constructor(canvas: HTMLCanvasElement, fov = 68) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(1);
    this.camera = new THREE.PerspectiveCamera(fov, 16 / 9, 0.05, 250);
    this.camera.rotation.order = "YXZ"; // yaw, then pitch: first-person style
    window.addEventListener("resize", () => this.resize());
    this.resize();
  }

  /** Vertical resolution in pixels. Width follows the window's aspect ratio. */
  get resolution() {
    return this.lines;
  }
  set resolution(lines: number) {
    this.lines = lines;
    this.resize();
  }
  get width() {
    return Math.round(this.lines * this.camera.aspect);
  }

  resize() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(Math.round(this.lines * aspect), this.lines, false);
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
