// Saves a map sent by the editor: `bun scripts/map-save.ts <name>`, with
// { map: base64 .ewmap, lines: [edits as typed] } on stdin. Prints { ok, file } or
// { ok: false, error } as JSON. The dev server runs this (apps/web/dev/map-save.ts) so
// that saving goes through the same code as `bun run map`.
import { decodeMap } from "@eightway/engine-shared";
import { isMapName, mapFile, ROOT, saveMap } from "./map-store.ts";

const name = process.argv[2] ?? "";
try {
  if (!isMapName(name)) throw new Error(`"${name}" isn't a map name`);
  const body = JSON.parse(await Bun.stdin.text()) as { map?: string; lines?: unknown };
  const bytes = new Uint8Array(Buffer.from(String(body.map ?? ""), "base64"));
  decodeMap(bytes); // refuse anything that isn't a whole, readable map
  const lines = Array.isArray(body.lines) ? body.lines.map(String).filter((l) => !/[\r\n]/.test(l)) : [];
  const file = mapFile(name);
  saveMap(file, bytes, ["# saved from the editor", ...lines]);
  console.log(JSON.stringify({ ok: true, file: file.slice(ROOT.length + 1) }));
} catch (e) {
  console.log(JSON.stringify({ ok: false, error: (e as Error).message }));
}
