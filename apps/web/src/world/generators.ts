// Maps made by code. `bun run map generate <name>` writes each to public/maps.
import type { WorldMap } from "@eightway/engine-shared";
import { galleryMap } from "./gallery.ts";
import { hillsMap } from "./hills.ts";

export const GENERATORS: Record<string, () => WorldMap> = {
  gallery: galleryMap,
  hills: hillsMap,
};
