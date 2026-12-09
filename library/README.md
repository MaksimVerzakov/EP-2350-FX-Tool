# library.ep2350.fans (retired)

The community packs now live inside the [EP-2350 FX Tool](https://ep2350.fans/): the LIBRARY tab lists them, each pack has its own page at `https://ep2350.fans/packs/<id>`, and the API is `https://ep2350.fans/api/*` (served by the main Worker, `../wrangler.jsonc`, with the same D1 database).

This folder only holds the Worker that keeps the old addresses working:

| Old address | Goes to |
|---|---|
| `library.ep2350.fans/?preset=<id>` | `301 https://ep2350.fans/packs/<id>` |
| `library.ep2350.fans/api/*` | `308 https://ep2350.fans/api/*` (same method and body) |
| `/robots.txt`, `/sitemap.xml`, `/llms.txt` | `301` to the FX Tool's files |
| anything else | `301 https://ep2350.fans/` |

```bash
npm run build:library    # bundles worker/index.ts into library/dist/_worker.js
npx wrangler deploy --config library/wrangler.jsonc
```

The Cloudflare Workers Builds setup for this Worker (build `npm run build:library`, deploy `npx wrangler deploy --config library/wrangler.jsonc`) keeps working unchanged.

## The pack database

Schema: `../migrations/`. Apply new migrations with:

```bash
npx wrangler d1 migrations apply ep-2350-presets-library --remote
```

Seed the official TE packs (optional, idempotent):

```bash
npm run seed:library:sql
npx wrangler d1 execute ep-2350-presets-library --remote --file=library/seed-official.sql
```
