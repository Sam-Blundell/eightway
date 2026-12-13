// Checkpoint 1, step 2: look at the terrain. A free-flying camera and dev tools;
// walking arrives in step 3.
import {
  applyEnvironment,
  FlyCamera,
  gridOverlay,
  Hud,
  Keys,
  LowResView,
  OUTDOORS,
  RESOLUTIONS,
  readView,
  terrainMesh,
  viewLink,
} from "@eightway/engine-client";
import { CELL } from "@eightway/engine-shared";
import * as THREE from "three";
import { TEST_SIZE, testTerrain } from "../world/test-terrain.ts";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const view = new LowResView(canvas);
const scene = new THREE.Scene();
const fog = applyEnvironment(scene, OUTDOORS);

const terrain = testTerrain();
scene.add(terrainMesh(terrain));
const grid = gridOverlay(terrain);
grid.visible = new URLSearchParams(location.search).get("grid") === "1";
scene.add(grid);

const keys = new Keys();
const centre = (TEST_SIZE * CELL) / 2;
const start = readView(location.search, { x: centre, y: 6, z: TEST_SIZE * CELL - 6, yaw: 0, pitch: -0.15 });
const fly = new FlyCamera(view.camera, canvas, keys, start);
if (new URLSearchParams(location.search).get("fog") === "0") setFog(false);

function setFog(on: boolean) {
  fog.near = on ? OUTDOORS.fogNear : 1e6;
  fog.far = on ? OUTDOORS.fogFar : 1e6;
}

const hud = new Hud();
let build = "local";
fetch("/version.json")
  .then((r) => (r.ok ? r.json() : null))
  .then((v) => {
    if (v?.commit) build = String(v.commit).slice(0, 7);
  })
  .catch(() => {});

let resIndex = 0;
let last = performance.now();
let fps = 0;
let frames = 0;
let fpsTime = last;

function tools() {
  if (keys.took("KeyR")) {
    resIndex = (resIndex + 1) % RESOLUTIONS.length;
    view.resolution = RESOLUTIONS[resIndex];
    hud.flash(`resolution ${view.width} x ${view.resolution}`);
  }
  if (keys.took("KeyG")) {
    grid.visible = !grid.visible;
    hud.flash(grid.visible ? "grid on (2 m cells)" : "grid off");
  }
  if (keys.took("KeyF")) {
    const on = fog.far !== OUTDOORS.fogFar;
    setFog(on);
    hud.flash(on ? "fog on" : "fog off");
  }
  if (keys.took("KeyH")) hud.visible = !hud.visible;
  if (keys.took("KeyL")) {
    const link = viewLink(fly.view);
    history.replaceState(null, "", link);
    navigator.clipboard?.writeText(link).then(
      () => hud.flash("view link copied"),
      () => hud.flash("view link is in the address bar"),
    );
  }
}

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  tools();
  fly.update(dt);
  view.render(scene);

  frames++;
  if (now - fpsTime > 500) {
    fps = (frames * 1000) / (now - fpsTime);
    frames = 0;
    fpsTime = now;
  }
  const v = fly.view;
  const ground = terrain.heightAt(v.x, v.z);
  hud.set([
    `eightway ${build} · ${Math.round(fps)} fps · ${view.width}x${view.resolution}`,
    `x ${v.x.toFixed(1)}  y ${v.y.toFixed(1)}  z ${v.z.toFixed(1)}  yaw ${Math.round((v.yaw * 180) / Math.PI)}°  pitch ${Math.round((v.pitch * 180) / Math.PI)}°`,
    `cell ${Math.floor(v.x / CELL)},${Math.floor(v.z / CELL)}  ground ${Number.isNaN(ground) ? "-" : ground.toFixed(2)} m`,
    fly.locked
      ? ""
      : "click to look · WASD fly · Space/C up/down · Shift fast\nR resolution · G grid · F fog · L copy view link · H hide",
  ]);
  hud.draw(now);
}
requestAnimationFrame(frame);

// For automated screenshots and poking around in the console.
Object.assign(window, { eightway: { scene, view, fly, terrain, ready: true } });
