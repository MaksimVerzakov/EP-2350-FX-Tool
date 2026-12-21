## Ticket

<!-- Write "Fixes" + the ticket ID to close it on merge, or "Part of" + the ID to only link it. Write "None" if there is no ticket. Put the ID at the end of the PR title, never at the start. This repo is public: don't paste private ticket details. -->

## Summary

<!-- What changed and why? Keep PRs small and scoped to one milestone. -->

## Verification

- [ ] `npm test` (includes `npm run lint:design`)
- [ ] `npm run test:ui`
- [ ] `npm run test:library`
- [ ] `npm run build`
- [ ] `npm run test:e2e` (`retries: 0`, zero flakes)
- [ ] `npm run test:e2e:prod` (built `dist/` + `dist/_worker.js` + `dist/_headers`)

## Threat Model (STRIDE)

<!-- Required for PRs touching Worker, /api/*, /mcp, /packs/*, auth, D1, headers/CSP, config parsing, or Web Serial. See SECURITY.md. Mark N/A for pure docs/non-security UI tweaks. -->

- **Spoofing / Auth:**
- **Tampering / Validation / CSRF / Escaping:**
- **Repudiation / Logging (no PII or secrets):**
- **Information Disclosure / Headers / CSP (`worker.ts` + `public/_headers`):**
- **Denial of Service / Rate & Size Limits:**
- **Elevation of Privilege / Fail-Closed Config:**

## Deployment Prerequisites

<!-- List any Cloudflare D1 migrations or Worker secrets required before/after merge, or write "None". -->

- [ ] No new D1 migrations or Worker secrets required *(or list `cf d1 migrations apply` / `cf workers secrets update` commands + post-deploy `npm run smoke:live`)*

## Before / After Screenshots (UI PRs Only)

<!-- Upload screenshots to the `pr-assets` branch under `pr-<number>/` and embed a comparison table. Remove this section for non-UI PRs. -->
