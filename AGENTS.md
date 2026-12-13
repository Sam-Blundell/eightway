# Rules for code changes

eightway is an engine for Daggerfall-style multiplayer worlds in the browser, plus its first game: a single story campaign about a frontier colony that went dark. Read docs/plan.md first; the live plan is linked there.

## How this repo is built

- **Port, don't evolve.** A frozen spike exists outside this repo. Code is ported from it one piece at a time, read and fixed on the way in. Never paste the spike in wholesale.
- **One step per commit.** Each step on the plan's "port from the spike" list is its own commit, small enough to review on a phone.

## Hard rules

- **Dependency direction:** `engine-shared` ← `engine-client` / `engine-server` ← `game` ← `apps/*`. Never import "down" this chain. Each package lists its own dependencies; Bun's isolated installs enforce it.
- **`engine-shared` stays pure:** no DOM, no Three.js, no Cloudflare APIs. It must run in a browser, a Durable Object, Bun and Vitest unchanged.
- **Units come from `engine-shared/src/units.ts`:** metres everywhere. Never hard-code cell size, player size or speeds.
- **One movement rule, one place:** collision and movement live only in `engine-shared/src/physics`. The client and server run the same `step()`.
- **Game content stays out of the engine:** story, items, clues and NPC behaviour go in `game` or `apps`.
- **Maps are code:** add builder helpers to `engine-shared` when a shape repeats.

## Conventions

- TypeScript, ES modules, explicit `.ts` extensions in relative imports.
- Bun for installs and scripts. Vite + `@cloudflare/vite-plugin` for dev and build, configured in `cloudflare.config.ts`.
- Vitest for tests. Physics changes come with tests; anything walkable gets a route test.
- Before pushing: `bun run ci` passes. It runs exactly what the deploy workflow runs (install, lint, typecheck, tests, build); a push that fails it never reaches the dev Worker.

## Cloudflare access for agents

Agents without Cloudflare credentials use the `ops` branch: put one `cf ...` command per line in `ops/commands.txt` and push to `ops`. The Ops workflow runs them with the repo's Cloudflare secrets and commits the output to `ops/results/` on that branch. Use it for reading (logs, resources, usage). Never run destructive commands without the owner asking.
