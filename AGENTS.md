# Agent Rules

## Commands

Run the matching checks before opening or updating any PR:

- `npm run lint:design` — Static design-system & `no alert()` checks (`scripts/lint-design.mjs`)
- `npm test` — Runs `lint:design` + DSP, codec, parser, validator, Web Serial, MCP & SEO suites (`test/run-test.mjs`)
- `npm run test:ui` — React component unit tests via Vitest + Testing Library (`test/components/`)
- `npm run test:library` — Community pack API, OTP auth, Turnstile, D1 migration upgrade & built-Worker tests
- `npm run build` — Typecheck (`tsc`), Vite bundle, `dist/_worker.js`, `dist/_headers`, and SEO/GEO assets
- `npm run test:e2e` — Playwright browser E2E tests against `vite dev` (`retries: 0`)
- `npm run test:e2e:prod` — Playwright E2E against the built `dist/` + `dist/_worker.js` + `dist/_headers` (`retries: 0`)
- `npm run smoke:live` — Non-destructive check against a live/preview Worker (defaults to `https://ep2350.fans`)

---

## Core Rules

1. **Worktree Isolation (One Chat = One Worktree)**:
   - Worktrees are managed on a **chat basis**: maintain **one worktree per chat/session** under `.worktrees/<branch-name>` (or a subagent workspace). All tasks, adjustments, and branch work within the same chat conversation take place in this single worktree rather than spawning multiple parallel worktrees.
   - **Always copy `.env` / `.env.local`** from the repository root into any newly created worktree so credentials, environment variables, and `GITHUB_TOKEN`/`GH_TOKEN` are always available.
   - **Clean up unused worktrees**: When a branch/PR is merged or a worktree is no longer needed, remove it (`git worktree remove --force .worktrees/<name>` and `git worktree prune`) to keep the repository clean.

2. **Branch & Pull Request Workflow (Never Push to `main`)**:
   - **NEVER commit or push directly to `main`**.
   - Always create a descriptive branch using prefixes:
     - `feat/<short-name>` for new features (triggers a **minor** version bump `x.Y.0` on merge)
     - `fix/<short-name>` for bug fixes or DSP/UI adjustments (triggers a **patch** version bump `x.y.Z` on merge)
     - `chore/<short-name>` or `docs/<short-name>` for maintenance/tooling/docs
   - Push the branch to `origin` (`git push -u origin <branch-name>`).
   - **Always open the Pull Request yourself** using `gh pr create` (or the GitHub API with `GITHUB_TOKEN`/`GH_TOKEN` from `.env.local`), following `.github/pull_request_template.md`, and output the PR link.
   - **Ticket ID goes last in the PR title**: `feat(library): add pack search (FX-12)`. `deploy.yml` reads the commit type from the start of the title, so a leading ID can release the wrong version.
   - **UI PRs require Before/After screenshots**: Whenever a PR includes UI changes, capture Before (`main`) and After (branch) screenshots, host them on the dedicated `pr-assets` branch (e.g., `pr-<number>/before.png` and `pr-<number>/after.png`) so `main` stays free of binary assets, and embed a Before/After comparison table in the PR description.

3. **Conventional Commits & Tag-Driven Semantic Versioning (SemVer)**:
   - Use Conventional Commit messages (`feat: ...`, `fix: ...`, `feat!: ...` / `BREAKING CHANGE: ...`, `chore: ...`, `docs: ...`).
   - Do **not** hardcode version strings in UI components or manually bump `package.json` in feature branches (which avoids merge conflicts across parallel PRs).
   - When a PR is merged into `main`, `.github/workflows/deploy.yml` automatically reads the latest `vX.Y.Z` Git tag, computes the next version (`major`, `minor`, or `patch`), pushes the new `vX.Y.Z` tag, injects `__APP_VERSION__` at build time, and deploys the updated build to GitHub Pages.

4. **Incremental, Quota-Conscious Delivery (Small Contained PRs, One Milestone at a Time)**:
   - The user is on a quota-limited plan where token/turn limits can end mid-session.
   - **Never build multiple milestones in one giant batch or one monolithic PR.**
   - Break work into small, self-contained milestones where **each milestone is its own small, complete, tested, and mergeable PR**.
   - Complete, test, push, and open the PR for **one milestone at a time**, then pause and state the exact **Next Step** clearly so that if quota limits are reached, completed work is already safely in a mergeable PR and the next session can pick up seamlessly.

5. **Design System (Read `DESIGN.md` Before Any UI Work)**:
   - Before adding or restyling any screen, component, dialog or control, read `DESIGN.md`. Don't invent styles: build with `src/components/ui/` first, then `src/theme/recipes.ts`, then `te-*` colour tokens (`src/theme/tokens.ts`) and `text-te-*` sizes (`tailwind.config.js`). No hex colours, stock Tailwind palette colours, `rounded-*` radii or soft shadows.
   - If a needed colour role, part or variant is missing, add it as `DESIGN.md` §7 describes (plus its row in `DESIGN.md`). `npm run lint:design` (also run by `npm test`) fails on off-system styling.

6. **Testing & Test Hygiene (Read `TESTING.md` Before Writing or Refactoring Tests)**:
   - Pick the right layer from `TESTING.md` §1. Test **behavior**, never source-code spelling (`fs.readFileSync` greps belong only in `scripts/lint-design.mjs`).
   - **Zero flaky tests**: `retries: 0` is permanent — never hide flakes with retries or `waitForTimeout()`.
   - Do not mock your own `/api/*` backend for happy-path integration proof; keep unmocked full-stack E2E and `npm run test:e2e:prod` green.
   - New D1 migrations require an upgrade test (`prev -> next`) using `scripts/sqlite-d1.mjs` plus a non-destructive `scripts/smoke-live.mjs` probe.
   - Delete obsolete/tombstone tests in the same PR when removing or refactoring features.

7. **Security & PR Threat Modeling (Read `SECURITY.md` Before Opening Security-Relevant PRs)**:
   - For any PR touching the Worker, `/api/*`, `/mcp`, `/packs/*`, auth, D1, headers/CSP, config parsing, or Web Serial, run the lightweight STRIDE check in `SECURITY.md` and include the summary + any required Cloudflare secrets or D1 migrations in the PR description.
   - Keep security headers/CSP synchronized between `src/mcp/worker.ts` and `public/_headers` (static HTML routes bypass `_worker.js`).
   - **Never** print, echo, log, or commit `.env`, `.env.local`, API keys, tokens, or secrets, and never put secrets under `"vars"` in `wrangler.jsonc`.

8. **Linear Tickets (What to Build and Its Status)**:
   - Linear says **what** to build, why, and its status. This file, `DESIGN.md`, `TESTING.md` and `SECURITY.md` say **how**. GitHub holds code, CI and merges. Don't copy one into another; link instead.
   - Work the user asks for directly in chat doesn't need a ticket.
   - **This repo's Linear team is `FX` (EP-2350 FX Tool). Only read, change or build `FX-` tickets.** The workspace also holds other projects: never touch their tickets from here, even when asked for "the next ticket". `FX-12` in these docs is an example ID.

   | Status | Meaning | Who moves it on |
   |---|---|---|
   | Triage | New and rough. A Backlog ticket with no Type label counts too | Agent (`triage` skill) |
   | Backlog | Understood, not approved | **User only**, to Ready |
   | Ready | Approved to build | Agent (`work-ticket` skill) |
   | In Progress | One ticket = one session, worktree and PR | Agent |
   | Needs Input | Blocked on a question in the comments | **User**, by answering and moving it back to Ready |
   | In Review | PR open, reviewed with fresh context (`review-ticket` skill) | **User only**, by merging |
   | Done | Merged and deployed | GitHub integration |

   - **Agents never move a ticket to Ready and never merge.** Those are the user's two approvals.
   - **Type labels (exactly one)**: Bug and Improvement use `fix/`, Feature uses `feat/`, Chore uses `chore/`, Docs uses `docs/`. **Area labels**: Editor, Library, Auth/API, MCP, Hardware, Design. **`human-only`**: agents don't build it.
   - Link the PR with `Fixes FX-12` in its description, or `Part of FX-12` when it doesn't finish the ticket. Split bigger work into sub-issues, one PR each (rule 4).
   - The Linear connector acts as the user, so start agent comments in Linear with "Agent:" to tell them apart.
   - **This repository is public; tickets are not.** Keep private details and exploit steps out of PRs, commits and branch names.
   - The skills live in `.claude/skills/<name>/SKILL.md`. Agents that don't load skills automatically should read the file.
