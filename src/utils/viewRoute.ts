import type { AppView } from '../components/TopBanner';

/**
 * Where each view lives in the URL:
 *   - HELP is a real path, `/guide`, so search engines index it (the build pre-renders it, see
 *     scripts/build-worker.mjs). On that path the hash is a section anchor (`/guide#effects`).
 *   - The working views live in the hash on the app root (`#/library`, `#/editor`, `#/samples`):
 *     they have nothing to index. Share links (`#pack=` / `#preset=`) open the editor.
 * Paths are kept relative to the app root, so the GitHub Pages copy under /EP-2350-FX-Tool/ works too.
 */
const HASH_VIEWS: readonly AppView[] = ['library', 'editor', 'samples'];

export const isSharePayloadHash = (hash: string) => /^#(pack|preset)=/.test(hash);

export const isGuidePath = (pathname: string) => /\/guide\/?$/.test(pathname);

/** A community pack's page, `/packs/<id>`: the Worker renders it for search engines; the app opens the pack. */
export const packIdFromPath = (pathname: string): string | null => /\/packs\/([a-zA-Z0-9_-]{1,64})\/?$/.exec(pathname)?.[1] ?? null;

/** The app root for the current path: `/` on ep2350.fans, `/EP-2350-FX-Tool/` on GitHub Pages. */
export const appRootPath = (pathname: string) =>
  pathname.replace(/(guide|packs\/[a-zA-Z0-9_-]+)\/?$/, '').replace(/[^/]*$/, '') || '/';

export function viewFromHash(hash: string): AppView | null {
  if (isSharePayloadHash(hash)) return 'editor';
  const m = /^#\/([a-z]+)\/?$/.exec(hash);
  return m && (HASH_VIEWS as readonly string[]).includes(m[1]) ? (m[1] as AppView) : null;
}

export const viewFromLocation = (pathname: string, hash: string): AppView | null =>
  isGuidePath(pathname) ? 'help' : viewFromHash(hash);

export const hashForView = (view: AppView) => `#/${view}`;
