# EP-2350 FX Tool: Testing Guide

**Read this before adding, editing, or refactoring tests.** Tests prove real runtime behavior, catch config/deployment drift, and never hide flakiness behind retries.

---

## 1. Choose the Right Test Layer

| What you changed | Where to test | Command |
| --- | --- | --- |
| DSP kernels, WAV codec, parser/serializer, validator, fitter, Web Serial protocol, MCP JSON-RPC, SEO generators | `test/run-test.mjs` | `npm test` |
| Design-system tokens, recipes, `DESIGN.md`, `no alert()/confirm()/prompt()` | `scripts/lint-design.mjs` | `npm run lint:design` (also runs in `npm test`) |
| React component branches hard to trigger in a browser (cross-origin hosts, offline errors, formatting edge cases) | `test/components/*.test.tsx` (Vitest + Testing Library + jsdom) | `npm run test:ui` |
| `/api/*`, passwordless email OTP auth, Turnstile Siteverify, `authClient`, D1 migrations, built `dist/_worker.js`, `smoke-live.mjs` | `test/library-api.test.mjs`, `test/auth-core.test.mjs` | `npm run test:library` |
| Real browser UI flows (Editor, Knobs, Samples, Your Packs, Web Serial UI, Multi-tab guard, Auth + Library) | `e2e/*.spec.ts` (Playwright against `vite dev`) | `npm run test:e2e` |
| Production bundle, `dist/_headers` CSP/security headers, pre-rendered `/guide`, `/privacy/`, `/terms/`, built `dist/_worker.js`, SSR `/packs/<id>` | `e2e/prod-build.spec.ts` (Playwright against `scripts/serve-prod-preview.mjs`) | `npm run test:e2e:prod` |
| Live or preview Cloudflare deployment (secrets, remote D1 migrations, headers, MCP, API routes) | `scripts/smoke-live.mjs` (non-destructive) | `npm run smoke:live -- <url>` |

---

## 2. Hard Rules

1. **Test behavior, never source-code spelling.**
   - Do **not** read `.tsx` files with `fs.readFileSync()` and assert on JSX, Tailwind strings, SVG coordinates, or symbol counts to test UI behavior. Write a Vitest component test (`test/components/`) or a Playwright E2E test (`e2e/`) instead.
   - Static source inspection belongs **only** in `scripts/lint-design.mjs` (design-system rules and `no alert()/confirm()/prompt()`) and `test/run-test.mjs` Suite 17j (secret-leak checks on `wrangler.jsonc` and `public/_headers`).

2. **Zero flaky tests (`retries: 0` is permanent).**
   - Both `playwright.config.ts` and `playwright.prod.config.ts` enforce `retries: 0` and `trace: 'retain-on-failure'`. **Never** re-enable retries to mask intermittent failures.
   - Never use `page.waitForTimeout()` or shell `sleep`. Wait on deterministic DOM states, accessible roles, or network/storage conditions (`expect(...).toBeVisible()`, `expect.poll(...)`).
   - Do not put `page.goto('/')` in a `beforeEach` if a test inside the block navigates directly to a hash URL (`/#pack=...`, `/#preset=...`); that creates a double-navigation race.

3. **Do not mock your own backend for happy-path integration proof.**
   - Mock only **external** boundaries (Resend email delivery, Cloudflare Turnstile script/Siteverify, Web Serial hardware).
   - Keep mocked `page.route('**/api/**')` specs strictly for UI error/edge states (`401`, `409`, `429`, `500`, `authConfigured: false`, Turnstile token gating).
   - Always keep unmocked full-stack browser E2E coverage (`e2e/auth-fullstack.spec.ts`, `e2e/prod-build.spec.ts`) exercising real `src/library/api.ts`, real `dist/_worker.js`, real SQLite/D1 queries, and real `HttpOnly` cookies across reloads.

4. **Test D1 migration upgrades, not just fresh databases.**
   - Use the shared SQLite D1 adapter in `scripts/sqlite-d1.mjs` (`createSqliteD1`) — never copy-paste another D1 shim.
   - Every new migration in `migrations/` must have:
     1. An **upgrade test** in `test/library-api.test.mjs` that populates a database at the previous migration, applies the new migration, and verifies both legacy rows and new functionality/foreign keys.
     2. A **non-destructive schema probe** in `scripts/smoke-live.mjs` (if new tables/columns affect live endpoints) plus a negative test in `test/library-api.test.mjs` proving `smoke-live.mjs` fails when the migration is missing.

5. **Test the production build, not only `vite dev`.**
   - `vite dev` runs dev-only middleware that hides bundling, relative `./assets/` path, `dist/_headers`, and CSP bugs.
   - Any change to `vite.config.ts`, `scripts/build-worker.mjs`, `src/mcp/worker.ts`, `public/_headers`, `public/`, or routing must pass `npm run build && npm run test:e2e:prod`.

6. **Verify live config after deploying backend/config changes.**
   - Run `npm run smoke:live` (defaults to `https://ep2350.fans`, or pass a preview URL) after merging changes to secrets, D1 migrations, headers, or Worker routes.

---

## 3. Test Cleanup Protocol

Whenever you refactor, rename, or remove a feature:
- **Delete dead and tombstone tests in the same PR.** Do not leave assertions checking that deleted files or retired features stay deleted (`!fs.existsSync(...)`) — git history owns removals.
- **Avoid duplicating coverage across layers.** If a Playwright E2E test already verifies a rendered flow end-to-end, delete any redundant static grep or brittle shallow assertion for the same behavior.
- **Check every failure before merging.** When fixing a bug, write a regression test that fails before the fix and passes after.
- **Keep test suites fast and isolated.** Generate unique emails/pack names in unmocked E2E tests so tests never collide on rate limits or `content_hash` deduplication.
