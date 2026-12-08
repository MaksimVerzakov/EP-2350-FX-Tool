import type { AppView } from '../components/TopBanner';

/**
 * Views live in the hash (`#/library`, `#/editor`, `#/samples`, `#/help`) so they work the same on
 * the Cloudflare Worker and the static GitHub Pages copy, which has no server-side routes.
 * Share links (`#pack=` / `#preset=`) use the hash too and always open the editor.
 */
const VIEWS: readonly AppView[] = ['library', 'editor', 'samples', 'help'];

export const isSharePayloadHash = (hash: string) => /^#(pack|preset)=/.test(hash);

export function viewFromHash(hash: string): AppView | null {
  if (isSharePayloadHash(hash)) return 'editor';
  const m = /^#\/([a-z]+)\/?$/.exec(hash);
  return m && (VIEWS as readonly string[]).includes(m[1]) ? (m[1] as AppView) : null;
}

export const hashForView = (view: AppView) => `#/${view}`;
