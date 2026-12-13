// Look at a map. A free-flying camera and dev tools; walking arrives in checkpoint 1 step 3.
// ?map=<name> loads public/maps/<name>.ewmap (default: gallery, the terrain exhibits).
// Y switches every cell to one fixed diagonal and back, to compare with automatic splits.
import {
  applyEnvironment,
  FlyCamera,
  gridOverlay,
  Hud,
  Keys,
  LowResView,
  loadMap,
  OUTDOORS,
  PerfMeter,
  RESOLUTIONS,
  readView,
  ScreenLabels,
  terrainMesh,
  viewLink,
} from "@eightway/engine-client";
import { CELL, SplitMode, type WorldMap } from "@eightway/engine-shared";
import * as THREE from "three";
import { EXHIBITS, GALLERY_START } from "../world/gallery.ts";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const view = new LowResView(canvas);
const scene = new THREE.Scene();
const fog = applyEnvironment(scene, OUTDOORS);
const hud = new Hud();
const params = new URLSearchParams(location.search);
const mapName = params.get("map") ?? "gallery";

try {
  start(await loadMap(mapName));
} catch (e) {
  hud.set([`eightway · ${(e as Error).message}`, "", "Try ?map=gallery or ?map=hills"]);
  hud.draw(performance.now());
  Object.assign(window, { eightway: { ready: true, error: (e as Error).message } });
}

function start(map: WorldMap) {
  const terrain = map.terrain;
  let mesh = terrainMesh(terrain);
  const grid = gridOverlay(terrain);
  grid.visible = params.get("grid") === "1";
  scene.add(mesh, grid);
  const labels = new ScreenLabels(
    mapName === "gallery"
      ? EXHIBITS.map((e) => ({
          x: e.x,
          y: (terrain.heightAt(e.x, e.z) || 0) + e.labelY,
          z: e.z,
          title: e.title,
          body: e.body,
        }))
      : [],
  );

  // Fixed splits, for comparison: remember the map's own modes so Y can put them back.
  const ownModes = terrain.splitModes.slice();
  let fixedSplits = false;
  function setFixedSplits(on: boolean) {
    fixedSplits = on;
    if (on) terrain.splitModes.fill(SplitMode.NwSe);
    else terrain.splitModes.set(ownModes);
    terrain.updateSplits();
    scene.remove(mesh);
    mesh.geometry.dispose();
    mesh = terrainMesh(terrain);
    scene.add(mesh);
  }
  if (params.get("splits") === "fixed") setFixedSplits(true);

  const keys = new Keys();
  const spawn = map.info.spawn ?? { x: terrain.sizeX / 2, z: terrain.sizeZ / 2 };
  const fallback =
    mapName === "gallery"
      ? GALLERY_START
      : { x: spawn.x, y: (terrain.heightAt(spawn.x, spawn.z) || 0) + 6, z: spawn.z, yaw: spawn.yaw ?? 0, pitch: -0.15 };
  const fly = new FlyCamera(view.camera, canvas, keys, readView(location.search, fallback));
  if (params.get("fog") === "0") setFog(false);

  function setFog(on: boolean) {
    // "Off" pushes the fog out of reach. near must stay below far: equal values make
    // the shader's smoothstep undefined, which some GPUs draw as solid fog.
    fog.near = on ? OUTDOORS.fogNear : 1e6;
    fog.far = on ? OUTDOORS.fogFar : 2e6;
  }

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
    if (keys.took("KeyY")) {
      setFixedSplits(!fixedSplits);
      hud.flash(fixedSplits ? "fixed splits: every cell NW-SE" : "the map's own splits");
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
      `eightway ${build} · ${mapName} ${terrain.sizeX}x${terrain.sizeZ} m · ${fixedSplits ? "fixed" : "map's own"} splits · ${view.width}x${view.resolution}`,
      `${Math.round(perf.fps)} fps · cpu ${perf.cpuMs.toFixed(1)} ms · ${s.calls} draws · ${s.triangles.toLocaleString()} tris · ${s.geometries} geo · ${s.textures} tex`,
      `x ${v.x.toFixed(1)}  y ${v.y.toFixed(1)}  z ${v.z.toFixed(1)}  yaw ${Math.round((v.yaw * 180) / Math.PI)}°  pitch ${Math.round((v.pitch * 180) / Math.PI)}°`,
      `building cell ${Math.floor(v.x / CELL)},${Math.floor(v.z / CELL)}  ground ${Number.isNaN(ground) ? "-" : ground.toFixed(2)} m`,
      fly.locked
        ? ""
        : "click to look · WASD fly · Space/C up/down · Shift fast\nR resolution · Y fixed splits · G grid · F fog · L copy view link · H hide",
    ]);
    hud.draw(now);
  }
  requestAnimationFrame(frame);

  // For automated screenshots and poking around in the console.
  Object.assign(window, { eightway: { scene, view, fly, map, ready: true } });
}
