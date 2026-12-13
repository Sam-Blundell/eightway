// The map file: a JSON header, then the terrain in chunks. Each chunk is packed and
// compressed on its own, so later we can load or send just the chunks near a player.
//
//   "EWMP"                  4 bytes
//   header length           u32, little-endian
//   header                  UTF-8 JSON (MapHeader)
//   per chunk, row by row:  u32 length, then deflate(chunk)
//
// A chunk covers up to MAP_CHUNK x MAP_CHUNK terrain cells and stores the corners on
// all four of its edges, so it can be read without its neighbours. Inside a chunk:
//   corner heights   each as the difference from a guess made from the corners to its
//                    west, north and north-west (exact on any flat slope), zigzag
//                    varints, so smooth ground packs down to almost nothing
//   cell words       u16 per cell: bits 0-1 the SplitMode, the rest reserved (zero)
import { strFromU8, strToU8, unzlibSync, zlibSync } from "fflate";
import { HEIGHT_UNIT, TERRAIN_SPACING } from "../units.ts";
import { Terrain } from "./terrain.ts";

export const MAP_FORMAT_VERSION = 1;
/** Terrain cells along each side of a chunk. */
export const MAP_CHUNK = 32;

const MAGIC = [0x45, 0x57, 0x4d, 0x50]; // "EWMP"
const SPLIT_BITS = 0b11;

/** Things about a map that aren't terrain. Kept small and readable: it's JSON in the file. */
export interface MapInfo {
  name: string;
  description?: string;
  /** Where players start, in metres. Height comes from the ground. */
  spawn?: { x: number; z: number; yaw?: number };
}

export interface WorldMap {
  info: MapInfo;
  terrain: Terrain;
}

interface MapHeader extends MapInfo {
  format: number;
  width: number;
  depth: number;
  spacing: number;
  heightUnit: number;
  chunk: number;
}

export function encodeMap(map: WorldMap): Uint8Array {
  const t = map.terrain;
  const header: MapHeader = {
    format: MAP_FORMAT_VERSION,
    ...map.info,
    width: t.width,
    depth: t.depth,
    spacing: t.spacing,
    heightUnit: HEIGHT_UNIT,
    chunk: MAP_CHUNK,
  };
  const parts: Uint8Array[] = [new Uint8Array(MAGIC)];
  const json = strToU8(JSON.stringify(header));
  parts.push(u32(json.length), json);
  forEachChunk(t, (x0, z0, x1, z1) => {
    const packed = zlibSync(packChunk(t, x0, z0, x1, z1), { level: 9 });
    parts.push(u32(packed.length), packed);
  });
  return concat(parts);
}

export function decodeMap(bytes: Uint8Array): WorldMap {
  if (bytes.length < 8 || MAGIC.some((b, i) => bytes[i] !== b)) throw new Error("Not an eightway map file");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 4;
  const headerLength = view.getUint32(at, true);
  at += 4;
  const header = JSON.parse(strFromU8(bytes.subarray(at, at + headerLength))) as MapHeader;
  at += headerLength;
  if (header.format !== MAP_FORMAT_VERSION) {
    throw new Error(`Map format ${header.format} isn't supported; this build reads format ${MAP_FORMAT_VERSION}`);
  }
  if (header.heightUnit !== HEIGHT_UNIT) throw new Error(`Map height unit ${header.heightUnit} != ${HEIGHT_UNIT}`);
  if (header.chunk !== MAP_CHUNK) throw new Error(`Map chunk size ${header.chunk} != ${MAP_CHUNK}`);
  const t = new Terrain(header.width, header.depth, 0, header.spacing);
  forEachChunk(t, (x0, z0, x1, z1) => {
    const length = view.getUint32(at, true);
    at += 4;
    unpackChunk(t, unzlibSync(bytes.subarray(at, at + length)), x0, z0, x1, z1);
    at += length;
  });
  if (at !== bytes.length) throw new Error("Map file has trailing bytes");
  t.updateSplits();
  const { format, width, depth, spacing, heightUnit, chunk, ...info } = header;
  return { info, terrain: t };
}

/** A new flat map. Width and depth in metres; they must be whole terrain cells. */
export function newMap(name: string, sizeX: number, sizeZ: number, height = 0, spacing = TERRAIN_SPACING): WorldMap {
  const w = sizeX / spacing;
  const d = sizeZ / spacing;
  return { info: { name, spawn: { x: sizeX / 2, z: sizeZ / 2 } }, terrain: new Terrain(w, d, height, spacing) };
}

function forEachChunk(t: Terrain, f: (x0: number, z0: number, x1: number, z1: number) => void) {
  for (let z0 = 0; z0 < t.depth; z0 += MAP_CHUNK) {
    for (let x0 = 0; x0 < t.width; x0 += MAP_CHUNK) {
      f(x0, z0, Math.min(x0 + MAP_CHUNK, t.width), Math.min(z0 + MAP_CHUNK, t.depth));
    }
  }
}

/** Cells [x0, x1) x [z0, z1); corners [x0, x1] x [z0, z1]. */
function packChunk(t: Terrain, x0: number, z0: number, x1: number, z1: number): Uint8Array {
  const out = new ByteWriter();
  const row = t.width + 1;
  const h = (ix: number, iz: number) => t.heights[iz * row + ix];
  for (let iz = z0; iz <= z1; iz++) {
    for (let ix = x0; ix <= x1; ix++) out.varint(zigzag(h(ix, iz) - guess(h, ix, iz, x0, z0)));
  }
  for (let cz = z0; cz < z1; cz++) {
    for (let cx = x0; cx < x1; cx++) out.u16(t.splitModes[cz * t.width + cx] & SPLIT_BITS);
  }
  return out.bytes();
}

function unpackChunk(t: Terrain, data: Uint8Array, x0: number, z0: number, x1: number, z1: number) {
  const r = new ByteReader(data);
  const row = t.width + 1;
  const h = (ix: number, iz: number) => t.heights[iz * row + ix];
  for (let iz = z0; iz <= z1; iz++) {
    for (let ix = x0; ix <= x1; ix++) t.heights[iz * row + ix] = guess(h, ix, iz, x0, z0) + unzigzag(r.varint());
  }
  for (let cz = z0; cz < z1; cz++) {
    for (let cx = x0; cx < x1; cx++) {
      const word = r.u16();
      if (word & ~SPLIT_BITS) throw new Error("Map uses cell data this build doesn't know about");
      t.splitModes[cz * t.width + cx] = word & SPLIT_BITS;
    }
  }
  if (!r.done) throw new Error("Map chunk is longer than expected");
}

/** Predict a corner from ones already written in this chunk: west + north - north-west. */
function guess(h: (ix: number, iz: number) => number, ix: number, iz: number, x0: number, z0: number) {
  if (ix > x0 && iz > z0) return h(ix - 1, iz) + h(ix, iz - 1) - h(ix - 1, iz - 1);
  if (ix > x0) return h(ix - 1, iz);
  if (iz > z0) return h(ix, iz - 1);
  return 0;
}

const zigzag = (n: number) => (n >= 0 ? n * 2 : -n * 2 - 1);
const unzigzag = (n: number) => (n % 2 === 0 ? n / 2 : -(n + 1) / 2);

function u32(n: number) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
}

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

class ByteWriter {
  private buf = new Uint8Array(1024);
  private n = 0;
  private room(k: number) {
    if (this.n + k <= this.buf.length) return;
    const next = new Uint8Array(Math.max(this.buf.length * 2, this.n + k));
    next.set(this.buf);
    this.buf = next;
  }
  varint(v: number) {
    this.room(5);
    let x = v;
    while (x >= 0x80) {
      this.buf[this.n++] = (x & 0x7f) | 0x80;
      x = Math.floor(x / 128);
    }
    this.buf[this.n++] = x;
  }
  u16(v: number) {
    this.room(2);
    this.buf[this.n++] = v & 0xff;
    this.buf[this.n++] = v >> 8;
  }
  bytes() {
    return this.buf.slice(0, this.n);
  }
}

class ByteReader {
  private n = 0;
  constructor(private buf: Uint8Array) {}
  get done() {
    return this.n === this.buf.length;
  }
  private byte() {
    if (this.n >= this.buf.length) throw new Error("Map chunk is shorter than expected");
    return this.buf[this.n++];
  }
  varint() {
    let v = 0;
    let scale = 1;
    for (;;) {
      const b = this.byte();
      v += (b & 0x7f) * scale;
      if (b < 0x80) return v;
      scale *= 128;
    }
  }
  u16() {
    return this.byte() | (this.byte() << 8);
  }
}
