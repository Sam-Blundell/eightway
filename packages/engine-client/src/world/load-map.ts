import { decodeMap, type WorldMap } from "@eightway/engine-shared";

/** Fetch and decode a map file. Map names are lower-case letters, digits and dashes. */
export async function loadMap(name: string, base = "/maps/"): Promise<WorldMap> {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`"${name}" isn't a map name`);
  const res = await fetch(`${base}${name}.ewmap`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`Map "${name}" not found (${res.status})`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Missing files come back as the app's index page, so check what we got.
  try {
    return decodeMap(bytes);
  } catch (e) {
    throw new Error(`Map "${name}" didn't load: ${(e as Error).message}`);
  }
}
