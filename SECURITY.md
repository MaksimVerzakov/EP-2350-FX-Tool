# EP-2350 FX Tool: Security & PR Threat Modeling

**Read this before opening any PR that touches the Cloudflare Worker, `/api/*`, `/mcp`, `/packs/*`, authentication, D1 migrations, headers/CSP, config parsing, or Web Serial.**

Every security-relevant PR must perform a 5-minute lightweight STRIDE check and summarize the findings (plus any deployment prerequisites) in the PR description.

---

## 1. Repository Attack Surfaces (What to Check)

### A. Cloudflare Worker vs. Static Assets Boundary
- `wrangler.jsonc` sets `assets.run_worker_first` only for `/mcp`, `/mcp/*`, `/api`, `/api/*`, `/packs/*`, and `/sitemap.xml`.
- **Static HTML routes (`/`, `/library`, `/editor`, `/samples`, `/guide`, `/privacy/`, `/terms/`) bypass `src/mcp/worker.ts` in production.**
- Whenever you change security headers or `Content-Security-Policy` in `src/mcp/worker.ts`, update `public/_headers` in the same PR and verify with `npm run build && npm run test:e2e:prod` (zero CSP violations) and `npm run smoke:live` after deploy.
- Never allow `_worker.js`, `_headers`, or `.assetsignore` to be served as public assets.

### B. Auth, Sessions & Abuse (`/api/auth/*`, `POST /api/presets`)
- **Fail closed**: missing `AUTH_SECRET`, `RESEND_API_KEY`, or `TURNSTILE_SECRET_KEY` must return `503` (never silently allow unauthenticated writes or fall back to a dev secret in production).
- **Same-origin CSRF**: state-changing and authenticated endpoints must check `isAllowedSameOrigin(request)` (`403` on cross-origin `Origin`) and enforce `Content-Type: application/json` (`415` otherwise).
- **No wildcard CORS on authenticated responses**: use `authJsonResponse()` (`Cache-Control: no-store`, no `Access-Control-Allow-Origin: *`) on `/api/auth/*` and `POST /api/presets`.
- **Cookies**: `HttpOnly; SameSite=Lax; Path=/api` (+ `Secure` on HTTPS); store only HMAC-hashed tokens in D1, never plaintext OTPs or session tokens.
- **Brute-force & abuse controls**: enforce atomic attempt claiming (`UPDATE ... WHERE attempts < ?`), single-use OTP consumption, cooldown/hourly rate limits, daily per-user submission caps, and Turnstile verification on `/api/auth/request-code`.

### C. SSR Pack Pages, Client XSS & JSON Hardening (`/packs/<id>`, `#pack=`, `parseConfigJson`)
- Escape all user-controlled fields (title, description, author, preset names/comments) before inserting into HTML attributes, HTML text, or `<script type="application/ld+json">` (escape `<`, `>`, `&`, `"`, `'`, and `</script>`).
- Never pass unsanitized user strings as the replacement argument to `String.prototype.replace()` — use a replacement callback `() => safeValue` so `$&`, `$'`, `` $` ``, and `$1` sequences cannot expand or break out of attributes.
- In `parseConfigJson` and API handlers, strip prototype-pollution keys (`__proto__`, `constructor`, `prototype`), reject non-object roots, and cap payload sizes and array lengths.

### D. D1 / SQLite & Privacy
- Parameterized `.bind(...)` queries only — never interpolate user input into SQL.
- Escape SQLite `LIKE` wildcards (`\`, `%`, `_`) with `ESCAPE '\'`.
- **Log hygiene**: Workers Logs must never log plaintext emails, OTPs, session tokens, IP addresses, API keys, or raw user pack JSON.
- Verify foreign-key deletion semantics (`ON DELETE CASCADE` for `sessions`, `ON DELETE SET NULL` for `presets.user_id`).

### E. Remote MCP Server (`/mcp`)
- Enforce request body size limits (`413`) and JSON-RPC batch size limits (`400`).
- Keep tool responses lean and avoid echoing untrusted input back into logs.

### F. Web Serial Hardware Interface (`src/utils/webSerial.ts`)
- Validate and sanitize filenames/paths before embedding in MicroPython commands (never allow unescaped quotes, newlines, or path traversal outside `/fat/`).
- Split REPL marker literals (`"__CFG_" + "START__"`) so REPL echo never collides with output parsers.
- Bound chunk sizes and check free disk blocks before writing.

---

## 2. Lightweight STRIDE PR Checklist

Include a short **Threat Model (STRIDE)** block in any PR touching the surfaces above:

- **Spoofing:** Are auth/session checks enforced on every mutating endpoint? Are cookies `HttpOnly` + `SameSite=Lax` + `Secure`? Does Turnstile guard public OTP issuance?
- **Tampering:** Are `Content-Type`, body sizes, schemas, `LIKE` wildcards, HTML/JSON-LD escaping, and Web Serial commands validated/escaped? Is same-origin CSRF checked?
- **Repudiation:** Are auth logins, pack creations, and errors logged as structured JSON without leaking PII/secrets?
- **Information Disclosure:** Are secrets absent from `wrangler.jsonc`, client bundles, logs, and error messages? Are authenticated responses `Cache-Control: no-store` without `ACAO: *`?
- **Denial of Service:** Are body size caps, batch caps, OTP cooldowns, hourly IP/email limits, and daily submission caps enforced?
- **Elevation of Privilege:** Do missing secrets/config fail closed (`503`)? Are dev bypass flags (`ALLOW_DEV_AUTH`, `ALLOW_UNVERIFIED_UPLOADS`, `EP2350_E2E_DEV_OTP`) unreachable in production builds and `wrangler.jsonc`?

---

## 3. Secret Hygiene & Deployment Prerequisites

- **Never** print, echo, or commit `.env`, `.env.local`, `GITHUB_TOKEN`, `GH_TOKEN`, `AUTH_SECRET`, `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`, or `USE_HASH_SALT`.
- **Never** add secret values under `"vars"` in `wrangler.jsonc` — secrets are managed only via `cf workers secrets update`.
- If a PR introduces a new secret, D1 migration, or header/routing change, list the exact rollout commands in the PR description (`cf d1 migrations apply`, `cf workers secrets update`) and run `npm run smoke:live` after deployment.
