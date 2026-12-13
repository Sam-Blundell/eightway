// Scale and units. Every distance in the engine is in metres (1 unit = 1 m).
// Change values here; never hard-code them elsewhere.

/** The world grid. */
export const CELL = 2; // metres per grid cell
export const HEIGHT_STEP = 0.25; // pieces snap to this vertical step
/**
 * Default metres between terrain corners. Separate from CELL, the building grid,
 * so terrain can be finer than walls and doors. Must divide CELL evenly.
 * 1 m was chosen after comparing 2, 1 and 0.5 m in the terrain gallery.
 */
export const TERRAIN_SPACING = 1;
/**
 * Terrain heights are stored as whole numbers of this step: 16-bit integers give
 * about ±512 m. A power of two, so every stored height is exact as a float and the
 * client and server always agree on the ground.
 */
export const HEIGHT_UNIT = 1 / 64;

/** The player's body. */
export const PLAYER_HEIGHT = 1.8;
export const EYE_HEIGHT = 1.6;
export const PLAYER_RADIUS = 0.3;
export const STEP_UP = 0.5; // highest ledge you can walk up without jumping

/** How the world is drawn. */
export const TEXELS_PER_METRE = 32;

export const snapHeight = (y: number) => Math.round(y / HEIGHT_STEP) * HEIGHT_STEP;
