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

Fly around a map or walk it: the terrain gallery by default, or `?map=<name>` for any map in `apps/web/public/maps`. `?walk=1` starts on foot. Click to capture the mouse.

| Key        | Does                                                 |
| ---------- | ---------------------------------------------------- |
| V          | switch between walking and flying                    |
| W A S D    | walk, or fly (flying forward follows where you look) |
| Shift      | run, or fly faster                                   |
| Space      | jump, or fly up                                      |
| C          | fly down                                             |
| Arrow keys | look, without the mouse                              |
| R          | switch resolution: 320×180-ish / 480×270-ish         |
| G          | show the 2 m cell grid                               |
| Y          | one fixed diagonal for every terrain cell            |
| F          | fog on / off                                         |
| L          | copy a link to the current view                      |
| H          | hide the info overlay                                |

On a phone or tablet: put your left thumb down anywhere on the left half for a thumbstick, drag on the right half to look, and use the jump and walk/fly buttons. It works upright, but landscape gives a wider view.

The overlay shows the build's commit, so you can tell which version you're looking at.

## Maps

A map is a `.ewmap` file in `apps/web/public/maps`, with a `.changes.txt` beside it listing every command that changed it. Open one with `?map=<name>`. Terrain corners are 1 m apart, heights are kept to 1/64 m, and each cell's diagonal is worked out from the heights around it, so ridges and banks in any direction stay clean.

The map tool works the same for people and agents:

```sh
bun run map help                                   # everything below, and every edit's options
bun run map new valley 256x192 2                   # a flat map, 2 m up
bun run map edit valley raise x=40 z=60 radius=10 amount=4
bun run map batch valley edits.txt                 # one edit per line, all or nothing
bun run map undo valley
bun run map render valley                          # top-down picture: shots/maps/valley.png
bun run map shot valley                            # screenshots in the game
bun run map walk valley 246,119 160,130 100,142    # can a player walk this way?
```

Edits: raise, lower, flatten, smooth, roughen, ramp (a straight sloping strip), path (a strip through several points: winding paths, roads, riverbeds) and split. Brushes are circles or boxes with smooth, linear or hard edges.

### The editor

Run `bun run dev`, open a map (`http://localhost:5173/?map=valley`) and press E. Fly with WASD, look by dragging with the right mouse button, and paint with the left: raise, lower, flatten, smooth and roughen, with the size on the mouse wheel. Ctrl+Z and Ctrl+Shift+Z undo and redo; Ctrl+S saves to the map's file and adds every edit to its `.changes.txt`, in the same words as the map tool. Press V to walk what you've made, and E to go back to editing. The editor only exists on the local dev server: the dev site and deploys don't include it, and have nowhere to save.

## Dev tools

- **View links:** `?x=40&y=6&z=70&yaw=0&pitch=-10` puts the camera there (yaw and pitch in degrees). `&grid=1` and `&fog=0` set the toggles. Press L in the game to copy the link for what you're looking at.
- **Screenshots:** `bun run shot` saves views of the local dev server to `shots/`. `--url` points it at the dev Worker, and `--view "name:x,y,z,yaw,pitch"` adds views (repeatable). It uses your local Chrome; set `CHROME_PATH` if it isn't found.
- **Ops:** Cloudflare commands for agents run through the `ops` branch; see AGENTS.md.
