# Plan

The live plan, with decisions, open questions and checkpoints, is the "Retro sprite world plan" doc:
https://claude.ai/artifact/URGJTtF5dSKDmJ5HahRAL7

## Summary (13 December 2026)

- **Game:** a single story campaign. A scouting group finds a frontier colony gone dark, rebuilds it, and works out what happened. Fantasy setting. The engine is reused later for something more sandbox-like.
- **World:** a grid of 2 m cells for building; heightmap terrain with corners every 1 m, each cell's diagonal worked out from the heights; holes for tunnels; modular pieces with edge walls and openings narrower than the cell; big interiors as separate cells behind doors.
- **Maps:** data files in `apps/web/public/maps`, made with `bun run map` (and, next, a browser editor) using one shared set of edits. See the README.
- **Movement:** 2D grid collision filtered by height ranges.
- **Lighting:** per-cell fog and ambient light, per-piece darkness, a fixed pool of point lights; a carried torch and day-night cycle planned on top.
- **Network:** the server owns the truth; WebSockets; one Durable Object per cell.
- **Stack:** TypeScript, Bun, Vite 8 + Cloudflare Vite plugin, Three.js (WebGL), Vitest, Biome.

## Spike

A throwaway spike (13 December 2026) proved the world model, the look and the multiplayer shape. It's frozen and kept outside this repo as a reference.
