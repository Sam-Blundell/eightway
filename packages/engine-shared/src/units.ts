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
export const STEP_DOWN = 0.6; // how far the ground can drop while you stay on it (slopes, stairs)
/** Steepest ground you can walk up, as rise over run: 1.73 is about 60 degrees. */
export const WALKABLE_SLOPE = 1.73;

/** Moving. */
export const WALK_SPEED = 3.6; // m/s
export const RUN_SPEED = 6.0;
export const GRAVITY = 18; // m/s², a little stronger than real for snappy jumps
export const JUMP_SPEED = 6.4; // about 1.1 m high
export const SLIDE_SPEED = 4; // m/s down ground too steep to stand on

/** The simulation runs in fixed ticks, the same on client and server. */
export const SIM_HZ = 30;
export const SIM_DT = 1 / SIM_HZ;

/** The wall round the edge of every map: how far it stands above the ground there, and how thick it is. */
export const BOUNDARY_WALL_HEIGHT = 4;
export const BOUNDARY_WALL_THICKNESS = 1;

/** How the world is drawn. */
export const TEXELS_PER_METRE = 32;

export const snapHeight = (y: number) => Math.round(y / HEIGHT_STEP) * HEIGHT_STEP;
