// Fly around a map or walk it, with dev tools.
// ?map=<name> loads public/maps/<name>.ewmap (default: gallery, the terrain exhibits).
// ?walk=1 starts on foot (at the spawn, or at x and z if given); V switches.
// Y switches every cell to one fixed diagonal and back, to compare with automatic splits.
import {
  applyEnvironment,
  boundaryWall,
  FlyCamera,
  gridOverlay,
  Hud,
  Keys,
  Look,
  LowResView,
  loadMap,
  OUTDOORS,
  PerfMeter,
  RESOLUTIONS,
  readView,
  ScreenLabels,
  TouchControls,
  terrainMesh,
  type View,
  viewLink,
  Walker,
} from "@eightway/engine-client";
import { CELL, EYE_HEIGHT, PLAYER_RADIUS, playerOnGround, SplitMode, type WorldMap } from "@eightway/engine-shared";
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
  scene.add(mesh, grid, boundaryWall(terrain));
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
  const start = readView(location.search, fallback);
  const look = new Look(canvas, keys, start.yaw, start.pitch);
  const touch = new TouchControls(canvas, look, keys, [
    { label: "jump", key: "Space" },
    { label: "walk/fly", key: "KeyV" },
  ]);
  const fly = new FlyCamera(view.camera, look, keys, start, touch.stick);
  const world = { terrain };
  let walker: Walker | null = null;
  if (params.get("walk") === "1") {
    const at = params.has("x") ? start : spawn;
    startWalking(at.x, at.z);
  }
  if (params.get("fog") === "0") setFog(false);

  /** Put a player on the ground at (x, z), or at the spawn if that's off the map. */
  function startWalking(x: number, z: number) {
    const inside = terrain.contains(x, z);
    const px = inside ? Math.min(Math.max(x, PLAYER_RADIUS), terrain.sizeX - PLAYER_RADIUS) : spawn.x;
    const pz = inside ? Math.min(Math.max(z, PLAYER_RADIUS), terrain.sizeZ - PLAYER_RADIUS) : spawn.z;
    walker = new Walker(view.camera, look, keys, world, playerOnGround(world, px, pz, look.yaw), touch.stick);
  }

  /** Where the camera is and where it's looking. */
  function camera(): View {
    const p = view.camera.position;
    return { x: p.x, y: p.y, z: p.z, yaw: look.yaw, pitch: look.pitch };
  }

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
      hud.flash(`resolution ${view.width} x ${view.height}`);
    }
    if (keys.took("KeyG")) {
      grid.visible = !grid.visible;
      hud.flash(grid.visible ? "grid on: 2 m building grid, faint lines = terrain corners" : "grid off");
    }
    if (keys.took("KeyV")) {
      if (walker) {
        const p = view.camera.position;
        fly.x = p.x;
        fly.y = p.y;
        fly.z = p.z;
        walker = null;
        hud.flash("flying");
      } else {
        startWalking(fly.x, fly.z);
        hud.flash("walking: WASD, Shift to run, Space to jump");
      }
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
      const url = new URL(location.href);
      if (walker) url.searchParams.set("walk", "1");
      else url.searchParams.delete("walk");
      const link = viewLink(camera(), url.toString());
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
    look.update(dt);
    if (walker) walker.update(dt);
    else fly.update(dt);
    view.render(scene);
    labels.update(view.camera);
    perf.end();

    const v = camera();
    const ground = terrain.heightAt(v.x, v.z);
    const p = walker?.state;
    const s = view.stats();
    // Phones get a shorter overlay: the screen is small and the thumbs are busy.
    if (touch.active) {
      hud.set([
        `eightway ${build} · ${mapName} · ${walker ? "walking" : "flying"} · ${Math.round(perf.fps)} fps`,
        `x ${v.x.toFixed(0)} z ${v.z.toFixed(0)} · ground ${Number.isNaN(ground) ? "-" : ground.toFixed(1)} m`,
        "left thumb: move · drag on the right: look",
      ]);
      hud.draw(now);
      return;
    }
    hud.set([
      `eightway ${build} · ${mapName} ${terrain.sizeX}x${terrain.sizeZ} m · ${walker ? "walking" : "flying"} · ${fixedSplits ? "fixed" : "map's own"} splits · ${view.width}x${view.height}`,
      `${Math.round(perf.fps)} fps · cpu ${perf.cpuMs.toFixed(1)} ms · ${s.calls} draws · ${s.triangles.toLocaleString()} tris · ${s.geometries} geo · ${s.textures} tex`,
      `x ${v.x.toFixed(1)}  y ${v.y.toFixed(1)}  z ${v.z.toFixed(1)}  yaw ${Math.round((v.yaw * 180) / Math.PI)}°  pitch ${Math.round((v.pitch * 180) / Math.PI)}°`,
      `building cell ${Math.floor(v.x / CELL)},${Math.floor(v.z / CELL)}  ground ${Number.isNaN(ground) ? "-" : ground.toFixed(2)} m${p ? `  ${p.grounded ? "on the ground" : "in the air"}, eye ${EYE_HEIGHT} m` : ""}`,
      look.locked
        ? ""
        : `click to look · ${walker ? "WASD walk · Shift run · Space jump" : "WASD fly · Space/C up/down · Shift fast"} · V ${walker ? "fly" : "walk"}\nR resolution · Y fixed splits · G grid · F fog · L copy view link · H hide`,
    ]);
    hud.draw(now);
  }
  requestAnimationFrame(frame);

  // For automated screenshots and poking around in the console.
  Object.assign(window, { eightway: { scene, view, fly, walker: () => walker, touch, map, ready: true } });
}
