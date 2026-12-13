// Text labels pinned to points in the world, drawn as crisp HTML over the low-res
// canvas (world-space text would be unreadable at 320x180).
import * as THREE from "three";

export interface Label {
  x: number;
  y: number;
  z: number;
  title: string;
  body?: string;
}

export class ScreenLabels {
  private root: HTMLElement;
  private items: { label: Label; el: HTMLElement }[] = [];
  private v = new THREE.Vector3();
  /** Labels further than this (metres) are hidden. */
  range = 70;
  visible = true;

  constructor(labels: Label[], parent: HTMLElement = document.body) {
    this.root = document.createElement("div");
    this.root.style.cssText = "position:fixed;inset:0;pointer-events:none;overflow:hidden";
    parent.appendChild(this.root);
    for (const label of labels) {
      const el = document.createElement("div");
      el.style.cssText =
        "position:absolute;transform:translate(-50%,-100%);max-width:260px;padding:4px 7px;background:rgba(10,10,14,.72);color:#f2ead8;font:12px/1.35 ui-monospace,Menlo,monospace;border-left:2px solid #ffd27a;white-space:normal";
      const title = document.createElement("b");
      title.textContent = label.title;
      el.appendChild(title);
      if (label.body) {
        const body = document.createElement("div");
        body.textContent = label.body;
        body.style.opacity = "0.85";
        el.appendChild(body);
      }
      this.root.appendChild(el);
      this.items.push({ label, el });
    }
  }

  update(camera: THREE.PerspectiveCamera) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (const { label, el } of this.items) {
      this.v.set(label.x, label.y, label.z);
      const dist = this.v.distanceTo(camera.position);
      this.v.project(camera);
      const onScreen = this.v.z < 1 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1;
      if (!this.visible || !onScreen || dist > this.range) {
        el.style.display = "none";
        continue;
      }
      el.style.display = "block";
      el.style.left = `${((this.v.x + 1) / 2) * w}px`;
      el.style.top = `${((1 - this.v.y) / 2) * h}px`;
      el.style.opacity = String(Math.min(1, (this.range - dist) / 15));
    }
  }
}
