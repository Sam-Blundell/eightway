// Route checks: walk a player along waypoints with the real movement rule and report
// whether they get there. For tests ("anything walkable gets a route test") and for the
// map tool, so a map's paths can be checked without opening the game.
import { SIM_DT, WALK_SPEED, WALKABLE_SLOPE } from "../units.ts";
import { type MoveWorld, playerOnGround, step } from "./move.ts";

export interface RouteResult {
  /** Reached every waypoint. */
  ok: boolean;
  /** How many waypoints were reached. */
  reached: number;
  /** Where the walker ended up, and when, in seconds. */
  end: { x: number; y: number; z: number };
  seconds: number;
  /** Lowest and highest ground on the way. */
  low: number;
  high: number;
  /** Why it stopped, when it didn't arrive. */
  problem?: string;
}

/** Within this many metres counts as at a waypoint. */
const ARRIVE = 0.6;

/**
 * Start on the ground at `from` and walk straight at each waypoint in turn. Gives up
 * on a waypoint after making no headway for two seconds, or taking three times as
 * long as walking there on the flat would.
 */
export function walkRoute(
  world: MoveWorld,
  from: { x: number; z: number },
  waypoints: { x: number; z: number }[],
): RouteResult {
  const t = world.terrain;
  for (const p of [from, ...waypoints]) {
    if (!t.contains(p.x, p.z)) return fail(`(${p.x}, ${p.z}) is off the map`);
  }
  const s = playerOnGround(world, from.x, from.z);
  let seconds = 0;
  let low = s.y;
  let high = s.y;
  for (let i = 0; i < waypoints.length; i++) {
    const goal = waypoints[i];
    const dist = () => Math.hypot(goal.x - s.x, goal.z - s.z);
    const limit = seconds + (dist() / WALK_SPEED) * 3 + 2;
    let best = dist();
    let bestAt = seconds;
    while (dist() > ARRIVE) {
      const yaw = Math.atan2(-(goal.x - s.x), -(goal.z - s.z));
      step(world, s, { seq: 0, mx: 0, mz: 1, yaw, jump: false, run: false }, SIM_DT);
      seconds += SIM_DT;
      low = Math.min(low, s.y);
      high = Math.max(high, s.y);
      if (dist() < best - 0.05) {
        best = dist();
        bestAt = seconds;
      }
      if (seconds - bestAt > 2 || seconds > limit) {
        // How steep is it ahead? Over the next half metre towards the goal.
        const d = dist();
        const ax = s.x + ((goal.x - s.x) / d) * 0.5;
        const az = s.z + ((goal.z - s.z) / d) * 0.5;
        const rise = (t.heightAt(ax, az) - t.heightAt(s.x, s.z)) / 0.5;
        const why =
          rise > WALKABLE_SLOPE
            ? `the ground ahead rises ${rise.toFixed(2)} m per metre (${degrees(rise)}°); players climb at most ${WALKABLE_SLOPE} (${degrees(WALKABLE_SLOPE)}°)`
            : "something ahead is too steep to climb";
        return {
          ...result(i),
          problem: `stuck at (${s.x.toFixed(1)}, ${s.z.toFixed(1)}), ${d.toFixed(1)} m short of waypoint ${i + 1}: ${why}`,
        };
      }
    }
  }
  return result(waypoints.length);

  function result(reached: number): RouteResult {
    return {
      ok: reached === waypoints.length,
      reached,
      end: { x: s.x, y: s.y, z: s.z },
      seconds,
      low,
      high,
    };
  }

  function fail(problem: string): RouteResult {
    return { ok: false, reached: 0, end: { x: from.x, y: 0, z: from.z }, seconds: 0, low: 0, high: 0, problem };
  }
}

const degrees = (slope: number) => Math.round((Math.atan(slope) * 180) / Math.PI);
