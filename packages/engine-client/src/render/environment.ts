// Sky colour, fog and light for a scene. Per-cell later; one outdoor setting for now.
import * as THREE from "three";

export interface Environment {
  sky: number; // background and fog colour
  fogNear: number; // metres
  fogFar: number; // metres
  ambient: number; // 0..1
  sun: number; // 0..1, directional light strength
}

export const OUTDOORS: Environment = { sky: 0x8fa9c4, fogNear: 18, fogFar: 72, ambient: 0.75, sun: 0.85 };

/** Adds lights and fog to a scene; returns the fog so tools can adjust it live. */
export function applyEnvironment(scene: THREE.Scene, env: Environment): THREE.Fog {
  scene.background = new THREE.Color(env.sky);
  const fog = new THREE.Fog(env.sky, env.fogNear, env.fogFar);
  scene.fog = fog;
  scene.add(new THREE.AmbientLight(0xffffff, env.ambient * Math.PI * 0.6));
  if (env.sun > 0) {
    const sun = new THREE.DirectionalLight(0xfff1d6, env.sun * Math.PI * 0.7);
    sun.position.set(0.55, 1, 0.3);
    scene.add(sun);
    scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x4a3f2a, 0.35 * Math.PI));
  }
  return fog;
}
