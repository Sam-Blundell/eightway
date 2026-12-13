# eightway

A first-person, Daggerfall-style world for the browser: 8-direction sprites, a grid world of heightmap terrain and modular pieces, separate interior cells, and multiplayer on Cloudflare Durable Objects.

Early days: the engine is being ported from a spike, one reviewed step at a time. See [docs/plan.md](docs/plan.md).

```sh
bun install
bun run dev      # http://localhost:5173, Cloudflare runtime running locally
bun run test
bun run typecheck
```
