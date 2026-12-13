import { strFromU8, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { decodeMap, encodeMap, MAP_CHUNK, newMap } from "./map-file.ts";
import { SplitMode, Terrain } from "./terrain.ts";

const rough = (x: number, z: number) => Math.sin(x * 0.37) * 6 + Math.cos(z * 0.21) * 9 + ((x * 7 + z * 13) % 5) * 0.1;

describe("map file", () => {
  it("round-trips heights, split modes and info exactly", () => {
    // Sizes that don't fill the last chunk, to exercise the edges.
    const t = new Terrain(MAP_CHUNK * 2 + 5, MAP_CHUNK + 3, 0, 1);
    t.shape(rough);
    t.setSplitMode(3, 4, SplitMode.NeSw);
    t.setSplitMode(MAP_CHUNK * 2 + 4, MAP_CHUNK + 2, SplitMode.NwSe);
    const info = { name: "test", description: "a test map", spawn: { x: 10, z: 12, yaw: 1.5 } };
    const back = decodeMap(encodeMap({ info, terrain: t }));
    expect(back.info).toEqual(info);
    expect(back.terrain.width).toBe(t.width);
    expect(back.terrain.depth).toBe(t.depth);
    expect(back.terrain.spacing).toBe(1);
    expect([...back.terrain.heights]).toEqual([...t.heights]);
    expect([...back.terrain.splitModes]).toEqual([...t.splitModes]);
    expect([...back.terrain.splits]).toEqual([...t.splits]);
  });

  it("packs flat ground and plain slopes to almost nothing", () => {
    const flat = newMap("flat", 256, 256, 3);
    expect(encodeMap(flat).length).toBeLessThan(4_000);
    const slope = newMap("slope", 256, 256);
    slope.terrain.shape((x, z) => x * 0.25 - z * 0.125);
    expect(encodeMap(slope).length).toBeLessThan(4_000);
  });

  it("keeps rough ground well under the raw size", () => {
    const m = newMap("rough", 256, 256);
    m.terrain.shape(rough);
    const raw = m.terrain.heights.byteLength + m.terrain.splitModes.length * 2;
    expect(encodeMap(m).length).toBeLessThan(raw / 2);
  });

  it("refuses files that aren't maps, or are from a newer format", () => {
    expect(() => decodeMap(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).toThrow(/Not an eightway map/);
    const bytes = encodeMap(newMap("x", 4, 4));
    const text = strFromU8(bytes, true);
    const newer = strToU8(text.replace('"format":1', '"format":9'), true);
    expect(() => decodeMap(newer)).toThrow(/format 9/);
  });

  it("places new maps' spawn in the middle", () => {
    expect(newMap("m", 64, 32).info.spawn).toEqual({ x: 32, z: 16 });
  });
});
