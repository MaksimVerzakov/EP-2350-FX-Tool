import type { AppView } from '../components/TopBanner';

/**
 * Where each view lives in the URL: a real path on the app root.
 *   - `/library`, `/editor`, `/samples`: the build writes a copy of the app shell for each
 *     (scripts/build-worker.mjs), so a reload or a typed address opens that tab.
 *   - HELP is `/guide`; the build pre-renders the guide into it for search engines. On that path
 *     the hash is a section anchor (`/guide#effects`).
 *   - The app root (`/`) opens the Library.
 * Share links (`#pack=` / `#preset=`) stay in the hash and open the editor. Old `#/editor` style
 * addresses still open their tab and are rewritten to the path.
 * Paths are kept relative to the app root, so the GitHub Pages copy under /EP-2350-FX-Tool/ works too.
 */
const VIEW_SEGMENTS: Record<AppView, string> = { library: 'library', editor: 'editor', samples: 'samples', help: 'guide' };
const SEGMENT_VIEWS = Object.fromEntries(Object.entries(VIEW_SEGMENTS).map(([view, seg]) => [seg, view])) as Record<string, AppView>;
const VIEW_PATH = /\/(library|editor|samples|guide)\/?$/;

export const isSharePayloadHash = (hash: string) => /^#(pack|preset)=/.test(hash);

export const isGuidePath = (pathname: string) => /\/guide\/?$/.test(pathname);

/** A community pack's page, `/packs/<id>`: the Worker renders it for search engines; the app opens the pack. */
export const packIdFromPath = (pathname: string): string | null => /\/packs\/([a-zA-Z0-9_-]{1,64})\/?$/.exec(pathname)?.[1] ?? null;

/** The app root for the current path: `/` on ep2350.fans, `/EP-2350-FX-Tool/` on GitHub Pages. */
export const appRootPath = (pathname: string) =>
  pathname.replace(/(library|editor|samples|guide|packs\/[a-zA-Z0-9_-]+)\/?$/, '').replace(/[^/]*$/, '') || '/';

/** The view a path names (`/editor` → editor), or null for the app root and other paths. */
export function viewFromPath(pathname: string): AppView | null {
  const m = VIEW_PATH.exec(pathname);
  return m ? SEGMENT_VIEWS[m[1]] : null;
}

/** An old hash address (`#/editor`), from before the views had paths. */
export function legacyHashView(hash: string): AppView | null {
  const m = /^#\/(library|editor|samples)\/?$/.exec(hash);
  return m ? (m[1] as AppView) : null;
}

export const viewFromLocation = (pathname: string, hash: string): AppView | null =>
  isGuidePath(pathname) ? 'help' : isSharePayloadHash(hash) ? 'editor' : (legacyHashView(hash) ?? viewFromPath(pathname));

/** The path of a view, on the app root the current path belongs to. */
export const pathForView = (view: AppView, pathname: string) => `${appRootPath(pathname)}${VIEW_SEGMENTS[view]}`;
