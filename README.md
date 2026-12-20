# EP-2350 FX Tool

A companion web workbench, DSP audio engine, hardware validator, community pack library, and **MCP server for AI assistants** for designing, auditioning, and deploying effect packs on the [Teenage Engineering EP-2350 (Ting) fx mic](https://teenage.engineering/guides/ep-2350).

- **Web App (Canonical)**: [ep2350.fans](https://ep2350.fans/) (GitHub Pages mirror: [maksimverzakov.github.io/EP-2350-FX-Tool](https://maksimverzakov.github.io/EP-2350-FX-Tool/))
- **Community packs**: the LIBRARY tab at [ep2350.fans](https://ep2350.fans/); each pack has its own page at `ep2350.fans/packs/<id>` (API: `ep2350.fans/api/presets`).
- **EP-2350 FX Tool Guide** (effects, BUS routing, limits, import/export, connecting the mic, MCP): [ep2350.fans/guide](https://ep2350.fans/guide)
- **MCP Server**: `https://ep2350.fans/mcp`
- **LLM Documentation**: [`llms.txt`](https://ep2350.fans/llms.txt) · [`llms-full.txt`](https://ep2350.fans/llms-full.txt)

---

## Overview

### 1. FX Tool Workbench
- **Preset & Chain Editor**: Build 4-preset packs across dual effect buses with control over Squeeze Handle, Shake, and LFO modulations.
- **Your Packs**: Keep as many packs as you like in the pack list. **NEW PACK**, imported `config.json` files and packs opened from links are all saved in your browser (`localStorage`), and edits save as you go. The official Teenage Engineering packs stay untouched: edits to them are kept only if you save the pack to the mic or export it, which adds a copy to Your Packs.
- **Instant Sharing**: Open and share individual presets or full packs via `#pack=` / `#preset=` links, with no account. The whole pack is in the link. Opening one adds it to Your Packs (a single preset becomes its own pack, named after the preset). If you already have a pack with that name but different contents, for example a fixed version re-sent by your AI, you choose **REPLACE** or **SAVE AS COPY**.
- **USB-C Hardware Integration**: **IMPORT** and **EXPORT** hardware `config.json` packs, or connect an EP-2350 in the browser over Web Serial for live parameter updates and saving.
- **Themes**: Switch between the **TING** (original EP-2350 green) and **FX** themes in the top-left badge.

### 2. DSP Audio Engine
- **Live Browser Auditioning**: Real-time audio engine modeled on the EP-2350 effects, interactive mic controls (slot switcher, handle lever, shake trigger), built-in sample/speech sources, and custom `.wav` loading.

### 3. Hardware Validator
- Validates preset chains, effect counts, single-instance hardware constraints, modulation targets, and sample routing before exporting `config.json` or sending presets to a device.

### 4. MCP Server for AI Assistants
- Connect your AI once, describe the sound you want, and get a link that opens the pack in the web app. Details below.

---

## Connect Your AI (MCP)

Add this link to your AI app as a connector (remote MCP server):

```
https://ep2350.fans/mcp
```

- **Claude**: Settings › Connectors › Add custom connector.
- **ChatGPT**: Settings › Apps & Connectors › Developer mode › Create.
- **Agents** (Claude Code, Cursor, Gemini CLI and others): add it as a remote MCP server over HTTP, e.g. `claude mcp add --transport http ep2350 https://ep2350.fans/mcp`.

Then ask for a sound ("a broken radio voice that gets clearer when I squeeze the handle"). The server gives the assistant three tools:

| Tool | What it does |
| :--- | :--- |
| `get_format_guide` | The `config.json` format and every effect's parameters, ranges and modulation depths. |
| `validate_pack` | Checks a pack or preset: every error with the exact field and a fix, a plain-language summary, and a share link that opens it in the web app. |
| `get_example_pack` | The three official Teenage Engineering packs as starting points. |

The server is stateless, needs no account and runs on a Cloudflare Worker next to the web app (`src/mcp/`). It uses the same effect registry and validation code as the editor.

It logs one short line per message (tool, client, verdict and issue codes, never the pack itself) and keeps it for 7 days. See the [privacy policy](https://ep2350.fans/privacy/) and [terms of use](https://ep2350.fans/terms/). `server.json` describes the server for the [MCP Registry](https://registry.modelcontextprotocol.io/).

Share links open the web app on the Worker's address (`ep2350.fans`), or on `EP2350_UI_URL` when that variable is set. Browsers keep saved data separately for each address, so packs opened there appear in Your Packs on that address, not on the GitHub Pages copy.

---

## Local Development
```bash
npm install
npm run dev           # Web app at http://localhost:3000, MCP at /mcp, local SQLite library API at /api
npm run lint:design   # Design-system & UI hygiene linter (DESIGN.md)
npm test              # Design lint + DSP, codec, parser, validator, Web Serial, MCP & SEO suites
npm run test:ui       # React component unit tests (Vitest + Testing Library)
npm run test:library  # Community pack API, OTP auth, Turnstile, D1 migration & built-Worker tests
npm run build         # Build the static app, dist/_worker.js, dist/_headers, and SEO/GEO assets
npm run test:e2e      # Playwright browser E2E tests against vite dev (retries: 0)
npm run test:e2e:prod # Playwright E2E against built dist/ + dist/_worker.js + dist/_headers
npm run smoke:live    # Non-destructive check against live prod (https://ep2350.fans) or a preview URL
```

`npm run dev` also serves a local, in-memory community pack API at `/api` (seeded with the official packs and a few examples). For contributor/agent guidelines see [`AGENTS.md`](AGENTS.md), [`DESIGN.md`](DESIGN.md), [`TESTING.md`](TESTING.md), and [`SECURITY.md`](SECURITY.md).

### Community pack database (Cloudflare D1)
The Worker (`wrangler.jsonc`) serves `/api` and `/packs/<id>` from the D1 database `ep-2350-presets-library` (ID `13ff380e-fa6c-449e-827b-d322e90b972b`). Schema: `migrations/`.

Manage it with Cloudflare's [`cf` CLI](https://developers.cloudflare.com/cf/) (`npm install --global cf`, then `cf auth login`). `cf` takes the database ID, not its name.

```bash
cf d1 migrations apply 13ff380e-fa6c-449e-827b-d322e90b972b
npm run seed:library:sql && cf d1 query 13ff380e-fa6c-449e-827b-d322e90b972b --sql="$(cat seed-official.sql)"   # official TE packs, idempotent
openssl rand -hex 32 | cf workers secrets update AUTH_SECRET --worker ep-2350-fx-tool --type secret_text        # HMAC secret for OTPs, sessions & IP hashes
pbpaste | cf workers secrets update RESEND_API_KEY --worker ep-2350-fx-tool --type secret_text                 # Resend API key for passwordless OTP emails
pbpaste | cf workers secrets update TURNSTILE_SECRET_KEY --worker ep-2350-fx-tool --type secret_text           # Turnstile secret key on /api/auth/request-code
openssl rand -hex 32 | cf workers secrets update USE_HASH_SALT --worker ep-2350-fx-tool --type secret_text      # salt for the daily, anonymous use count
npm run smoke:live                                                                                             # verify live secrets, migrations & security headers
```

Deploys still run through Workers Builds with `wrangler.jsonc` when a PR merges into `main`.

---

## Loading Config onto Hardware

- **USB-C Live Mode** (Chrome or Edge on desktop): Click **Connect the mic**. The app opens the pack stored on the mic (listed as **ON THE MIC** in the pack list) and follows the mic's preset and sample slots. The block then splits into **SAVE**, which writes the open pack to the mic, and **EJECT**. Your Packs stay available, so you can open one and save it to the mic.
- **Disk Export**: Click **EXPORT**, mount the EP-2350 (`fx-mic disk`) over USB-C, copy `config.json` to the root folder, and eject the disk.
- **One tab at a time**: Only one tab can talk to the mic and save packs. Other tabs of the app are dimmed until you close the active one.
