// Checkpoint 1: look at the terrain. A free-flying camera and dev tools; walking arrives
// in step 3. ?map=gallery (default) shows terrain exhibits; ?map=hills the original test map.
// ?terrain=2|1|0.5 sets the terrain's corner spacing in metres; T cycles it live.
// ?splits=fixed uses one diagonal for every cell instead of fitted splits; Y toggles it.
import {
  applyEnvironment,
  FlyCamera,
  gridOverlay,
  Hud,
  Keys,
  LowResView,
  OUTDOORS,
  PerfMeter,
  RESOLUTIONS,
  readView,
  ScreenLabels,
  terrainMesh,
  viewLink,
} from "@eightway/engine-client";
import { CELL, TERRAIN_SPACING } from "@eightway/engine-shared";
import * as THREE from "three";
import { EXHIBITS, GALLERY_START, galleryTerrain } from "../world/gallery.ts";
import { TEST_SIZE_M, testTerrain } from "../world/test-terrain.ts";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const view = new LowResView(canvas);
const scene = new THREE.Scene();
const fog = applyEnvironment(scene, OUTDOORS);

const params = new URLSearchParams(location.search);
const map = params.get("map") === "hills" ? "hills" : "gallery";
const SPACINGS = [2, 1, 0.5];
let spacing = SPACINGS.includes(Number(params.get("terrain"))) ? Number(params.get("terrain")) : TERRAIN_SPACING;
let fitted = params.get("splits") !== "fixed";

let terrain = buildTerrain();
let mesh = terrainMesh(terrain);
let grid = gridOverlay(terrain);
grid.visible = params.get("grid") === "1";
scene.add(mesh, grid);
const labels = new ScreenLabels(
  map === "gallery"
    ? EXHIBITS.map((e) => ({
        x: e.x,
        y: (terrain.heightAt(e.x, e.z) || 0) + e.labelY,
        z: e.z,
        title: e.title,
        body: e.body,
      }))
    : [],
);

function buildTerrain() {
  return map === "hills" ? testTerrain(spacing) : galleryTerrain(spacing, fitted);
}

/** Rebuild the terrain, keeping the camera where it is. */
function rebuild() {
  terrain = buildTerrain();
  const gridOn = grid.visible;
  scene.remove(mesh, grid);
  mesh.geometry.dispose();
  mesh = terrainMesh(terrain);
  grid = gridOverlay(terrain);
  grid.visible = gridOn;
  scene.add(mesh, grid);
}

const keys = new Keys();
const centre = TEST_SIZE_M / 2;
const start = readView(
  location.search,
  map === "hills" ? { x: centre, y: 6, z: TEST_SIZE_M - 6, yaw: 0, pitch: -0.15 } : GALLERY_START,
);
const fly = new FlyCamera(view.camera, canvas, keys, start);
if (params.get("fog") === "0") setFog(false);

function setFog(on: boolean) {
  // "Off" pushes the fog out of reach. near must stay below far: equal values make
  // the shader's smoothstep undefined, which some GPUs draw as solid fog.
  fog.near = on ? OUTDOORS.fogNear : 1e6;
  fog.far = on ? OUTDOORS.fogFar : 2e6;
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
const perf = new PerfMeter();

function tools() {
  if (keys.took("KeyR")) {
    resIndex = (resIndex + 1) % RESOLUTIONS.length;
    view.resolution = RESOLUTIONS[resIndex];
    hud.flash(`resolution ${view.width} x ${view.resolution}`);
  }
  if (keys.took("KeyG")) {
    grid.visible = !grid.visible;
    hud.flash(grid.visible ? "grid on: 2 m building grid, faint lines = terrain corners" : "grid off");
  }
  if (keys.took("KeyT")) {
    spacing = SPACINGS[(SPACINGS.indexOf(spacing) + 1) % SPACINGS.length];
    rebuild();
    hud.flash(`terrain corners every ${spacing} m`);
  }
  if (keys.took("KeyY") && map === "gallery") {
    fitted = !fitted;
    rebuild();
    hud.flash(fitted ? "fitted splits: each cell picks its diagonal" : "fixed splits: every cell NW-SE");
  }
  if (keys.took("KeyF")) {
    const on = fog.far !== OUTDOORS.fogFar;
    setFog(on);
    hud.flash(on ? "fog on" : "fog off");
  }
  if (keys.took("KeyH")) {
    hud.visible = !hud.visible;
    labels.visible = hud.visible;
  }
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
  perf.begin();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  tools();
  fly.update(dt);
  view.render(scene);
  labels.update(view.camera);
  perf.end();

  const v = fly.view;
  const ground = terrain.heightAt(v.x, v.z);
  const s = view.stats();
  hud.set([
    `eightway ${build} · ${map} · terrain ${spacing} m, ${fitted && map === "gallery" ? "fitted" : "fixed"} splits${map === "gallery" && spacing !== 2 ? " (labels describe 2 m)" : ""} · ${view.width}x${view.resolution}`,
    `${Math.round(perf.fps)} fps · cpu ${perf.cpuMs.toFixed(1)} ms · ${s.calls} draws · ${s.triangles.toLocaleString()} tris · ${s.geometries} geo · ${s.textures} tex`,
    `x ${v.x.toFixed(1)}  y ${v.y.toFixed(1)}  z ${v.z.toFixed(1)}  yaw ${Math.round((v.yaw * 180) / Math.PI)}°  pitch ${Math.round((v.pitch * 180) / Math.PI)}°`,
    `building cell ${Math.floor(v.x / CELL)},${Math.floor(v.z / CELL)}  ground ${Number.isNaN(ground) ? "-" : ground.toFixed(2)} m`,
    fly.locked
      ? ""
      : "click to look · WASD fly · Space/C up/down · Shift fast\nR resolution · T terrain spacing · Y splits · G grid · F fog · L copy view link · H hide",
  ]);
  hud.draw(now);
}
requestAnimationFrame(frame);

// For automated screenshots and poking around in the console.
Object.assign(window, {
  eightway: { scene, view, fly, map, ready: true, terrain: () => terrain, rebuild },
});
