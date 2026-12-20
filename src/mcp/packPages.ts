import type { D1Database } from '../library/d1Types';
import { encodePackToHash } from '../utils/presetUrl';

/**
 * Community pack pages on the app's own domain:
 *   - /packs/<id>   the app shell with the pack's title, description, canonical URL, social tags and
 *                   JSON-LD, and the pack itself (presets, notes, effects) in the HTML, so search engines
 *                   and link previews read it. In a browser the app starts and opens the pack.
 *   - /sitemap.xml  the static sitemap from the build, plus every community pack page.
 * The official TE packs (`te-` ids) are already on the home page, so they get no sitemap entry.
 */

export const PACK_PATH = /^\/packs\/([a-zA-Z0-9_-]{1,64})\/?$/;

interface PackRow {
  id: string;
  title: string;
  description: string;
  author_name: string;
  config_json: string;
  use_count: number;
  created_at: number;
}

interface PackPreset {
  name: string;
  comment: string;
  effects: string[];
}

type AssetFetcher = { fetch: (request: Request) => Promise<Response> };

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const isoDate = (epoch: number) => {
  const ms = epoch < 1e12 ? epoch * 1000 : epoch;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
};

function readPresets(config: Record<string, unknown>): PackPreset[] {
  const presets = Array.isArray(config.presets) ? (config.presets as Array<Record<string, unknown>>) : [];
  return presets
    .slice()
    .sort((a, b) => Number(a.pos ?? 0) - Number(b.pos ?? 0))
    .map((p, i) => ({
      name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : `PRESET ${i + 1}`,
      comment: typeof p.comment === 'string' ? p.comment.trim() : '',
      effects: (Array.isArray(p.list) ? (p.list as Array<Record<string, unknown>>) : [])
        .map((fx) => String(fx.effect ?? ''))
        .filter((fx) => fx && fx !== 'SAMPLE')
    }));
}

/**
 * Replaces one tag in the app shell using a function replacer so `$` sequences
 * (`$1`, `$'`, `` $` ``, `$&`) in user-controlled strings are never expanded.
 */
function swap(html: string, pattern: RegExp, replacement: string): string {
  return pattern.test(html) ? html.replace(pattern, () => replacement) : html;
}

/** Replaces an attribute value captured between open/close groups without `$` expansion. */
function swapAttr(html: string, pattern: RegExp, value: string): string {
  return pattern.test(html) ? html.replace(pattern, (_match, open: string, close: string) => `${open}${value}${close}`) : html;
}

function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/-->/g, '--\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function withHead(
  shell: string,
  head: { title: string; description: string; url: string; jsonLd?: unknown; noindex?: boolean },
  rootHtml: string
): string {
  const t = escapeHtml(head.title);
  const d = escapeHtml(head.description);
  const u = escapeHtml(head.url);
  let html = shell;
  // The shell's asset paths are relative ("./assets/…"); /packs/<id> is one level down.
  html = html.replace(/<head>/i, () => '<head>\n    <base href="/" />');
  html = swap(html, /<title>[\s\S]*?<\/title>/, `<title>${t}</title>`);
  html = swapAttr(html, /(<meta\s+name="description"\s+content=")[^"]*(")/, d);
  html = swapAttr(html, /(<link\s+rel="canonical"\s+href=")[^"]*(")/, u);
  html = swapAttr(html, /(<meta\s+property="og:url"\s+content=")[^"]*(")/, u);
  html = swapAttr(html, /(<meta\s+property="og:type"\s+content=")[^"]*(")/, 'article');
  html = swapAttr(html, /(<meta\s+property="og:title"\s+content=")[^"]*(")/, t);
  html = swapAttr(html, /(<meta\s+property="og:description"\s+content=")[^"]*(")/, d);
  html = swapAttr(html, /(<meta\s+name="twitter:title"\s+content=")[^"]*(")/, t);
  html = swapAttr(html, /(<meta\s+name="twitter:description"\s+content=")[^"]*(")/, d);
  if (head.noindex) html = swapAttr(html, /(<meta\s+name="robots"\s+content=")[^"]*(")/, 'noindex');
  html = swap(
    html,
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    head.jsonLd ? `<script type="application/ld+json">${serializeJsonLd(head.jsonLd)}</script>` : ''
  );
  html = swap(html, /\s*<noscript>[\s\S]*?<\/noscript>/, '');
  return swap(html, /<div id="root"><\/div>/, `<div id="root">${rootHtml}</div>`);
}

async function fetchShell(request: Request, assets: AssetFetcher): Promise<string> {
  const res = await assets.fetch(new Request(new URL('/', request.url).toString(), { method: 'GET' }));
  return res.text();
}

export async function handlePackPage(
  request: Request,
  id: string,
  env: { DB?: D1Database; ASSETS?: AssetFetcher },
  appBaseUrl: string
): Promise<Response> {
  if (!env.ASSETS) return new Response('Not Found', { status: 404 });
  const base = appBaseUrl.replace(/\/+$/, '');
  const url = `${base}/packs/${id}`;
  const shell = await fetchShell(request, env.ASSETS);
  const htmlHeaders = { 'Content-Type': 'text/html; charset=utf-8' };

  let row: PackRow | null = null;
  try {
    row =
      (await env.DB?.prepare(
        `SELECT id, title, description, author_name, config_json, use_count, created_at
         FROM presets WHERE id = ? AND type = 'pack'`
      )
        .bind(id)
        .first<PackRow>()) ?? null;
  } catch {
    row = null;
  }

  if (!row) {
    const html = withHead(
      shell,
      { title: 'Pack not found | EP-2350 FX Tool', description: 'This pack is not in the EP-2350 FX Tool library.', url, noindex: true },
      '<main><h1>Pack not found</h1><p>This pack is not in the library. <a href="/">Open the EP-2350 FX Tool</a>.</p></main>'
    );
    return new Response(request.method === 'HEAD' ? null : html, { status: 404, headers: htmlHeaders });
  }

  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(row.config_json) as Record<string, unknown>;
  } catch {
    config = {};
  }
  const presets = readPresets(config);
  const effects = [...new Set(presets.flatMap((p) => p.effects))];
  const author = row.author_name?.trim() || 'Anonymous';
  const description =
    row.description?.trim() ||
    `A 4-preset pack for the Teenage Engineering EP-2350 (Ting) fx mic: ${presets.map((p) => p.name).join(', ')}.`;
  const created = isoDate(row.created_at);
  const shareHash = encodePackToHash(config);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CreativeWork',
        name: row.title,
        description,
        url,
        author: { '@type': 'Person', name: author },
        ...(created ? { dateCreated: created } : {}),
        keywords: ['EP-2350', 'Ting', 'Teenage Engineering', 'preset pack', ...effects].join(', '),
        isPartOf: { '@type': 'WebApplication', name: 'EP-2350 FX Tool', url: `${base}/` },
        interactionStatistic: { '@type': 'InteractionCounter', interactionType: 'https://schema.org/UseAction', userInteractionCount: row.use_count }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'EP-2350 FX Tool', item: `${base}/` },
          { '@type': 'ListItem', position: 2, name: row.title, item: url }
        ]
      }
    ]
  };

  const root = `<main data-testid="pack-page">
      <h1>${escapeHtml(row.title)}</h1>
      <p>EP-2350 pack by ${escapeHtml(author)} · ${row.use_count} uses</p>
      <p>${escapeHtml(description)}</p>
      <ol>${presets
        .map(
          (p) =>
            `<li><h2>${escapeHtml(p.name)}</h2>${p.comment ? `<p>${escapeHtml(p.comment)}</p>` : ''}${
              p.effects.length ? `<p>Effects: ${escapeHtml(p.effects.join(', '))}</p>` : ''
            }</li>`
        )
        .join('')}</ol>
      <p><a href="/${shareHash}">Open this pack in the EP-2350 FX Tool</a></p>
    </main>`;

  const html = withHead(shell, { title: `${row.title} · EP-2350 pack by ${author} | EP-2350 FX Tool`, description, url, jsonLd }, root);
  return new Response(request.method === 'HEAD' ? null : html, {
    status: 200,
    headers: { ...htmlHeaders, 'Cache-Control': 'public, max-age=300' }
  });
}

/** The build's static sitemap plus one entry per community pack page. */
export async function handleSitemap(
  request: Request,
  env: { DB?: D1Database; ASSETS?: AssetFetcher },
  appBaseUrl: string
): Promise<Response> {
  const base = appBaseUrl.replace(/\/+$/, '');
  const staticRes = env.ASSETS ? await env.ASSETS.fetch(request) : null;
  let xml = staticRes && staticRes.ok ? await staticRes.text() : '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n';
  try {
    const result = await env.DB?.prepare(
      `SELECT id, created_at FROM presets WHERE type = 'pack' AND id NOT LIKE 'te-%' ORDER BY created_at DESC LIMIT 5000`
    ).all<{ id: string; created_at: number }>();
    const entries = (result?.results ?? [])
      .map((r) => {
        const lastmod = isoDate(r.created_at);
        return [
          '  <url>',
          `    <loc>${base}/packs/${escapeHtml(r.id)}</loc>`,
          ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
          '    <changefreq>monthly</changefreq>',
          '    <priority>0.6</priority>',
          '  </url>'
        ].join('\n');
      })
      .join('\n');
    if (entries) xml = xml.replace('</urlset>', `${entries}\n</urlset>`);
  } catch {
    // D1 unavailable: the static sitemap still lists the app, the guide and the legal pages.
  }
  return new Response(request.method === 'HEAD' ? null : xml, {
    status: 200,
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
  });
}
