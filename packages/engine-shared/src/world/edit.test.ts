import { describe, expect, it } from "vitest";
import { applyEdit, brushWeight, EditError, parseEdit, revertEdit } from "./edit.ts";
import { Split, SplitMode, Terrain } from "./terrain.ts";

const flat = (size = 64, h = 0) => new Terrain(size, size, h, 1);

describe("parseEdit", () => {
  it("turns command-line strings into a typed edit", () => {
    expect(parseEdit({ op: "raise", x: "10", z: "12.5", radius: "4", amount: "-2" })).toEqual({
      op: "raise",
      x: 10,
      z: 12.5,
      radius: 4,
      amount: -2,
    });
  });

  it("says what's wrong, with an example", () => {
    expect(() => parseEdit({ op: "dig" })).toThrow(/Unknown edit "dig". Edits: raise/);
    expect(() => parseEdit({ op: "raise", x: 1, z: 1, radius: 3 })).toThrow(/needs amount.*Example: raise/);
    expect(() => parseEdit({ op: "raise", x: 1, z: 1, radius: 3, amount: 1, size: 2 })).toThrow(/no "size"/);
    expect(() => parseEdit({ op: "raise", x: "ten", z: 1, radius: 3, amount: 1 })).toThrow(/x must be a number/);
    expect(() => parseEdit({ op: "raise", x: 1, z: 1, radius: 0, amount: 1 })).toThrow(/radius must be more than 0/);
    expect(() => parseEdit({ op: "raise", x: 1, z: 1, radius: 2, amount: 1, shape: "star" })).toThrow(/circle, box/);
    expect(() => parseEdit({ op: "x" })).toThrow(EditError);
    expect(() => parseEdit({ op: "flatten", x: 1, z: 1, radius: 3, height: "" })).toThrow(/height is empty/);
  });
});

describe("brushes", () => {
  it("weigh 1 at the centre down to 0 at the edge", () => {
    const b = { x: 10, z: 10, radius: 4 };
    expect(brushWeight(b, 10, 10)).toBe(1);
    expect(brushWeight(b, 12, 10)).toBeCloseTo(0.5, 6);
    expect(brushWeight(b, 14.01, 10)).toBe(0);
    expect(brushWeight({ ...b, falloff: "none" }, 13.9, 10)).toBe(1);
    expect(brushWeight({ ...b, falloff: "linear" }, 13, 10)).toBeCloseTo(0.25, 6);
    // A box reaches its corners; a circle doesn't.
    expect(brushWeight({ ...b, shape: "box", falloff: "none" }, 13.5, 13.5)).toBe(1);
    expect(brushWeight({ ...b, falloff: "none" }, 13.5, 13.5)).toBe(0);
    expect(brushWeight({ ...b, shape: "box", radiusZ: 1, falloff: "none" }, 13, 11.5)).toBe(0);
  });

  it("raise and lower by the amount at the centre, nothing beyond the radius", () => {
    const t = flat();
    applyEdit(t, parseEdit({ op: "raise", x: 20, z: 20, radius: 6, amount: 4 }));
    expect(t.heightAt(20, 20)).toBe(4);
    expect(t.heightAt(27, 20)).toBe(0);
    expect(t.heightAt(23, 20)).toBeGreaterThan(0);
    applyEdit(t, parseEdit({ op: "lower", x: 20, z: 20, radius: 6, amount: 4 }));
    expect(t.heightAt(20, 20)).toBe(0);
  });

  it("flatten to a height, or to the ground at the centre", () => {
    const t = flat();
    t.shape((x) => x * 0.25);
    applyEdit(t, parseEdit({ op: "flatten", x: 20, z: 20, radius: 5, height: 2, falloff: "none" }));
    for (const x of [16, 20, 24]) expect(t.heightAt(x, 20)).toBe(2);
    applyEdit(t, parseEdit({ op: "flatten", x: 40, z: 20, radius: 3, falloff: "none" }));
    expect(t.heightAt(38, 20)).toBe(10);
  });

  it("smooth takes the edge off a cliff", () => {
    const t = flat();
    t.shape((x) => (x >= 20 ? 6 : 0));
    const before = t.corner(20, 20) - t.corner(19, 20);
    applyEdit(t, parseEdit({ op: "smooth", x: 20, z: 20, radius: 6, strength: 1 }));
    expect(t.corner(20, 20) - t.corner(19, 20)).toBeLessThan(before * 0.75);
  });

  it("roughen is the same every time for the same seed", () => {
    const a = flat();
    const b = flat();
    const e = parseEdit({ op: "roughen", x: 30, z: 30, radius: 12, amount: 2, seed: 7 });
    applyEdit(a, e);
    applyEdit(b, e);
    expect([...a.heights]).toEqual([...b.heights]);
    expect(a.heightRange().max).toBeGreaterThan(0.2);
  });

  it("snap rounds the heights it changes", () => {
    const t = flat();
    applyEdit(t, parseEdit({ op: "raise", x: 20, z: 20, radius: 8, amount: 3, snap: 0.5 }));
    for (let x = 12; x <= 28; x++) expect((t.corner(x, 20) / 0.5) % 1).toBe(0);
  });
});

describe("ramp", () => {
  it("slopes evenly between its ends and blends into the ground", () => {
    const t = flat();
    applyEdit(t, parseEdit({ op: "ramp", x1: 10, z1: 30, x2: 50, z2: 30, width: 4, h1: 0, h2: 8 }));
    expect(t.heightAt(10, 30)).toBe(0);
    expect(t.heightAt(30, 30)).toBeCloseTo(4, 1);
    expect(t.heightAt(50, 30)).toBe(8);
    expect(t.heightAt(30, 31.5)).toBeCloseTo(4, 1); // inside the strip
    expect(t.heightAt(30, 40)).toBe(0); // well outside
  });
});

describe("path", () => {
  it("follows its points, sloping evenly along its length", () => {
    const t = flat();
    // An L: 20 m east then 20 m south, rising 0 to 8 m.
    applyEdit(t, parseEdit({ op: "path", points: "10,10/30,10/30,30", heights: "0/4/8", width: 2, edge: 1 }));
    expect(t.heightAt(20, 10)).toBeCloseTo(2, 1);
    expect(t.heightAt(30, 10)).toBeCloseTo(4, 1);
    expect(t.heightAt(30, 20)).toBeCloseTo(6, 1);
    expect(t.heightAt(30, 30)).toBeCloseTo(8, 1);
    expect(t.heightAt(20, 20)).toBe(0); // inside the L, away from the strip
  });

  it("checks its points and heights", () => {
    expect(() => parseEdit({ op: "path", points: "10,10" })).toThrow(/2 to 256 points/);
    expect(() => parseEdit({ op: "path", points: "10,10/20" })).toThrow(/x,z\/x,z/);
    expect(() => parseEdit({ op: "path", points: "1,1/2,2/3,3", heights: "0/1" })).toThrow(/one height per point/);
    expect(
      parseEdit({
        op: "path",
        points: [
          [1, 2],
          [3, 4],
        ],
      }),
    ).toEqual({
      op: "path",
      points: [
        [1, 2],
        [3, 4],
      ],
    });
  });
});

describe("undo", () => {
  it("puts back exactly what an edit changed", () => {
    const t = flat();
    t.shape((x, z) => Math.sin(x * 0.3) * 3 + z * 0.1);
    const before = t.heights.slice();
    const splits = t.splits.slice();
    const records = [
      applyEdit(t, parseEdit({ op: "raise", x: 10, z: 10, radius: 20, amount: 5 })),
      applyEdit(t, parseEdit({ op: "smooth", x: 30, z: 30, radius: 10 })),
      applyEdit(t, parseEdit({ op: "split", x: 5.5, z: 5.5, radius: 3, mode: "nesw" })),
    ];
    for (const r of records.reverse()) if (r) revertEdit(t, r);
    expect([...t.heights]).toEqual([...before]);
    expect([...t.splits]).toEqual([...splits]);
    expect(t.splitModes.every((m) => m === SplitMode.Auto)).toBe(true);
  });

  it("returns null when nothing changes", () => {
    const t = flat();
    expect(applyEdit(t, parseEdit({ op: "raise", x: 500, z: 500, radius: 4, amount: 1 }))).toBeNull();
    expect(applyEdit(t, parseEdit({ op: "flatten", x: 10, z: 10, radius: 4, height: 0 }))).toBeNull();
  });
});

describe("split", () => {
  it("forces the cell under a point, or every cell in a radius", () => {
    const t = flat();
    applyEdit(t, parseEdit({ op: "split", x: 3.2, z: 4.9, mode: "nesw" }));
    expect(t.split(3, 4)).toBe(Split.NeSw);
    expect(t.splitModes.filter((m) => m !== SplitMode.Auto).length).toBe(1);
    applyEdit(t, parseEdit({ op: "split", x: 20, z: 20, radius: 2, mode: "nesw" }));
    expect(t.split(19, 19)).toBe(Split.NeSw);
    expect(t.split(23, 20)).toBe(Split.NwSe);
  });
});
