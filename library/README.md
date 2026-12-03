# EP-2350 Presets Library

Standalone community library of EP-2350 packs (one `config.json` each, the file the mic loads) for the [EP-2350 FX Tool](https://ep2350.fans/), built to run 100% on the **Cloudflare Free Tier** (Workers Static Assets + D1 + Turnstile, no credit card / R2 required).

## Local Development

```bash
npm run dev:library      # Starts Vite + local Worker API on http://localhost:3001 (in-memory SQLite seeded with official packs)
npm run test:library     # Builds library/dist/_worker.js and runs the API test suite against 0001_init.sql
npm run build:library    # Typechecks, builds SPA + Worker into library/dist/
```

## First-Time Cloudflare Deployment ($0 Free Tier)

### 1. Create the D1 Database & Apply Schema
```bash
npx wrangler d1 create ep-2350-presets-library
```
Copy the printed `database_id` into `library/wrangler.jsonc`, then apply the schema migration:
```bash
npx wrangler d1 migrations apply ep-2350-presets-library --config library/wrangler.jsonc --remote
```

### 2. Seed the 3 Official TE Packs (Optional)
```bash
npm run seed:library:sql
npx wrangler d1 execute ep-2350-presets-library --config library/wrangler.jsonc --remote --file=library/seed-official.sql
```

### 2b. Approving Community Packs for AI / MCP Search
The website lists all uploaded packs immediately (`verified = 0` by default), while the MCP `search_packs` tool only returns `verified = 1` packs (the 3 official TE packs are verified automatically by migration `0002_add_verified.sql` and the seed script). To approve a community pack after review:
```bash
npx wrangler d1 execute ep-2350-presets-library --config library/wrangler.jsonc --remote --command "UPDATE presets SET verified = 1 WHERE id = '<pack-id>'"
```

### 3. Enable Cloudflare Turnstile (Free Bot Protection)
1. In the Cloudflare Dashboard → **Turnstile** → **Add widget** (Managed mode) for your library domain (e.g. `ep-2350-presets-library.<subdomain>.workers.dev`).
2. Add the public **Site Key** under `"vars"` in `library/wrangler.jsonc`:
   ```jsonc
   "vars": {
     "FX_TOOL_URL": "https://ep2350.fans",
     "TURNSTILE_SITE_KEY": "<your-site-key>"
   }
   ```
3. Store the private **Secret Key** and daily hash salt as Worker secrets:
   ```bash
   npx wrangler secret put TURNSTILE_SECRET_KEY --config library/wrangler.jsonc
   npx wrangler secret put USE_HASH_SALT --config library/wrangler.jsonc
   ```

### 4. Build & Deploy
```bash
npm run build:library
npx wrangler deploy --config library/wrangler.jsonc
```

### 5. Optional: Auto-Deploy on Git Push (Cloudflare Workers Builds)
In Cloudflare Dashboard → **Workers & Pages** → **Create** → connect this GitHub repo:
- **Root directory**: `.`
- **Build command**: `npm run build:library`
- **Deploy command**: `npx wrangler deploy --config library/wrangler.jsonc`
