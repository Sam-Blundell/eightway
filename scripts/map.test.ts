// Smoke tests for the map tool: run it the way people and agents do.
import { afterAll, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { decodeMap } from "@eightway/engine-shared";
import { spawnSync } from "bun";

const dir = mkdtempSync(join(tmpdir(), "map-test-"));
const name = `smoke-${process.pid}`;
const file = join(dir, `${name}.ewmap`);
const history = resolve(import.meta.dir, "../.map-history", name);
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  rmSync(history, { recursive: true, force: true });
});

function map(...args: string[]) {
  const r = spawnSync(["bun", join(import.meta.dir, "map.ts"), ...args]);
  return { ok: r.exitCode === 0, out: r.stdout.toString() + r.stderr.toString() };
}
const heightAt = (x: number, z: number) => decodeMap(new Uint8Array(readFileSync(file))).terrain.heightAt(x, z);

describe("map tool", () => {
  it("makes a map, edits it and undoes the edit", () => {
    expect(map("new", file, "64x48", "2").ok).toBe(true);
    const r = map("edit", file, "raise", "x=20", "z=20", "radius=8", "amount=3");
    expect(r.out).toContain("raise: changed");
    expect(heightAt(20, 20)).toBe(5);
    expect(map("undo", file).out).toContain("raise x=20 z=20 radius=8 amount=3");
    expect(heightAt(20, 20)).toBe(2);
  });

  it("applies a batch all or nothing, and logs it", () => {
    const edits = join(dir, "edits.txt");
    writeFileSync(edits, "flatten x=10 z=10 radius=4 height=0 falloff=none\nraise x=30 z=30 radius=4\n");
    const bad = map("batch", file, edits);
    expect(bad.ok).toBe(false);
    expect(bad.out).toMatch(/Line 2: raise needs amount/);
    expect(heightAt(10, 10)).toBe(2); // the first line wasn't saved either
    writeFileSync(
      edits,
      '# comment\nflatten x=10 z=10 radius=4 height=0 falloff=none\n{"op":"lower","x":30,"z":30,"radius":4,"amount":1}\n',
    );
    expect(map("batch", file, edits).ok).toBe(true);
    expect(heightAt(10, 10)).toBe(0);
    expect(heightAt(30, 30)).toBe(1);
    const log = readFileSync(file.replace(".ewmap", ".changes.txt"), "utf8");
    expect(log).toContain("lower x=30 z=30 radius=4 amount=1");
  });

  it("renders, and round-trips heights through a PNG", () => {
    const png = join(dir, "top.png");
    expect(map("render", file, "--out", png).ok).toBe(true);
    expect(existsSync(png)).toBe(true);
    const heights = join(dir, "heights.png");
    const before = readFileSync(file);
    expect(map("export", file, heights).ok).toBe(true);
    expect(map("import", file, heights).ok).toBe(true);
    expect([...decodeMap(new Uint8Array(readFileSync(file))).terrain.heights]).toEqual([
      ...decodeMap(new Uint8Array(before)).terrain.heights,
    ]);
  });

  it("explains mistakes", () => {
    expect(map("edit", file, "raise", "x=1", "z=1", "size=3", "amount=1").out).toContain('raise has no "size"');
    expect(map("edit", file, "raise", "x=500", "z=1", "radius=3", "amount=1").out).toContain("off the map");
    expect(map("new", file, "64x48").out).toContain("already exists");
    expect(map("shot", file, "--view", "spawn").out).toContain("A view is name:x,y,z,yaw,pitch");
    expect(map("walk", file, "1,1", "60,40").ok).toBe(true);
  });
});
