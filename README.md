# eightway

A first-person, Daggerfall-style world for the browser: 8-direction sprites, a grid world of heightmap terrain and modular pieces, separate interior cells, and multiplayer on Cloudflare Durable Objects.

Early days: the engine is being ported from a spike, one reviewed step at a time. See [docs/plan.md](docs/plan.md).

```sh
bun install
bun run dev        # http://localhost:5173, with the Cloudflare runtime running locally
bun run test
bun run typecheck
bun run check      # lint and formatting
```

Every push to `main` deploys to the dev Worker: <https://eightway-dev.samcalblundell.workers.dev>.

## In the browser (checkpoint 1)

Fly around a map: the terrain gallery by default, or `?map=<name>` for any map in `apps/web/public/maps`. Click to capture the mouse.

| Key        | Does                                         |
| ---------- | -------------------------------------------- |
| W A S D    | fly (forward follows where you look)         |
| Space / C  | up / down                                    |
| Shift      | faster                                       |
| Arrow keys | look, without the mouse                      |
| R          | switch resolution: 320×180-ish / 480×270-ish |
| G          | show the 2 m cell grid                       |
| Y          | one fixed diagonal for every terrain cell    |
| F          | fog on / off                                 |
| L          | copy a link to the current view              |
| H          | hide the info overlay                        |

The overlay shows the build's commit, so you can tell which version you're looking at.

## Maps

A map is one `.ewmap` file in `apps/web/public/maps`: terrain heights every 1 m, stored as whole 1/64 m steps in compressed 32 m chunks, with a small JSON header (name, description, spawn). Each terrain cell is two triangles; which diagonal it's split along is worked out from the heights around it, so ridges and banks in any direction stay clean. `bun run map help` lists the map tool's commands.

## Dev tools

- **View links:** `?x=40&y=6&z=70&yaw=0&pitch=-10` puts the camera there (yaw and pitch in degrees). `&grid=1` and `&fog=0` set the toggles. Press L in the game to copy the link for what you're looking at.
- **Screenshots:** `bun run shot` saves views of the local dev server to `shots/`. `--url` points it at the dev Worker, and `--view "name:x,y,z,yaw,pitch"` adds views (repeatable). It uses your local Chrome; set `CHROME_PATH` if it isn't found.
- **Ops:** Cloudflare commands for agents run through the `ops` branch; see AGENTS.md.
