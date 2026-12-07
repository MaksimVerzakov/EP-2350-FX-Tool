import type { D1Database, LibraryWorkerEnv } from './d1Types';
import { buildFxToolLink, type LibraryEntryType } from './presetMetadata';

/**
 * Dynamic SEO and GEO (Generative Engine Optimization) endpoints for the EP-2350 Presets Library:
 *   - /robots.txt   welcomes search and AI crawlers, points to /sitemap.xml
 *   - /sitemap.xml  dynamically lists / and every published pack URL from D1
 *   - /llms.txt     dynamically summarizes the library, JSON API, and published packs for LLMs
 *   - / & /?preset= enriches index.html with pack-specific metadata (title, OG, Twitter, JSON-LD,
 *                   <noscript>) or a crawlable catalog list so non-JS crawlers and social cards
 *                   read real pack details.
 */

export const DEFAULT_LIBRARY_URL = 'https://library.ep2350.fans';
export const DEFAULT_FX_TOOL_URL = 'https://ep2350.fans';
const NOSCRIPT_CATALOG_MARKER = '<!-- LIBRARY_NOSCRIPT_CATALOG -->';

interface SeoPackRow {
  id: string;
  type: LibraryEntryType;
  title: string;
  description: string;
  author_name: string;
  config_json: string;
  effects_json: string;
  has_handle: number;
  has_shake: number;
  has_lfo: number;
  use_count: number;
  created_at: number;
}

function cleanBaseUrl(url: string | undefined, fallback: string): string {
  const raw = (url || fallback).trim().replace(/\/+$/, '');
  return raw || fallback;
}

export function resolveLibraryBaseUrl(requestUrl: URL, env: LibraryWorkerEnv): string {
  if (env.LIBRARY_URL && env.LIBRARY_URL.trim()) {
    return cleanBaseUrl(env.LIBRARY_URL, DEFAULT_LIBRARY_URL);
  }
  return cleanBaseUrl(requestUrl.origin, DEFAULT_LIBRARY_URL);
}

export function resolveFxToolBaseUrl(env: LibraryWorkerEnv): string {
  return cleanBaseUrl(env.FX_TOOL_URL, DEFAULT_FX_TOOL_URL);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(text: string): string {
  return escapeHtml(text);
}

function escapeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

function safeParseEffects(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function formatModList(row: Pick<SeoPackRow, 'has_handle' | 'has_shake' | 'has_lfo'>): string[] {
  const mods: string[] = [];
  if (row.has_handle === 1) mods.push('handle');
  if (row.has_shake === 1) mods.push('shake');
  if (row.has_lfo === 1) mods.push('lfo');
  return mods;
}

function extractPresetNames(configJson: string): string[] {
  try {
    const parsed = JSON.parse(configJson) as { presets?: Array<{ name?: unknown }> };
    if (!Array.isArray(parsed?.presets)) return [];
    return parsed.presets
      .map((p, i) => (typeof p?.name === 'string' && p.name.trim() ? p.name.trim() : `PRESET ${i + 1}`))
      .slice(0, 4);
  } catch {
    return [];
  }
}

function toIsoDate(epoch: number): string {
  if (!Number.isFinite(epoch) || epoch <= 0) return '';
  // D1 created_at is stored in milliseconds (Date.now()), while legacy rows may use seconds.
  const ms = epoch >= 1e12 ? epoch : epoch * 1000;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '';
  const iso = date.toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : '';
}

export function handleLibraryRobotsTxt(libraryBaseUrl: string): Response {
  const base = cleanBaseUrl(libraryBaseUrl, DEFAULT_LIBRARY_URL);
  const body = [
    '# EP-2350 Presets Library — allow search engines and AI search/retrieval crawlers',
    'User-agent: *',
    'Allow: /',
    '',
    'User-agent: Googlebot',
    'Allow: /',
    '',
    'User-agent: Bingbot',
    'Allow: /',
    '',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    '',
    'User-agent: ChatGPT-User',
    'Allow: /',
    '',
    'User-agent: GPTBot',
    'Allow: /',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    '',
    'User-agent: ClaudeBot',
    'Allow: /',
    '',
    'User-agent: Claude-SearchBot',
    'Allow: /',
    '',
    'User-agent: Applebot',
    'Allow: /',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    ''
  ].join('\n');

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    }
  });
}

export async function handleLibrarySitemapXml(libraryBaseUrl: string, db?: D1Database): Promise<Response> {
  const base = cleanBaseUrl(libraryBaseUrl, DEFAULT_LIBRARY_URL);
  const urls: string[] = [
    [
      '  <url>',
      `    <loc>${escapeXml(base)}/</loc>`,
      '    <changefreq>daily</changefreq>',
      '    <priority>1.0</priority>',
      '  </url>'
    ].join('\n')
  ];

  if (db) {
    try {
      const result = await db
        .prepare(
          `SELECT id, created_at
           FROM presets
           ORDER BY use_count DESC, created_at DESC
           LIMIT 500`
        )
        .all<{ id: string; created_at: number }>();

      for (const row of result.results || []) {
        const lastmod = toIsoDate(Number(row.created_at));
        const lines = [
          '  <url>',
          `    <loc>${escapeXml(`${base}/?preset=${encodeURIComponent(row.id)}`)}</loc>`
        ];
        if (lastmod) lines.push(`    <lastmod>${lastmod}</lastmod>`);
        lines.push('    <changefreq>weekly</changefreq>');
        lines.push('    <priority>0.8</priority>');
        lines.push('  </url>');
        urls.push(lines.join('\n'));
      }
    } catch {
      // Fall back to homepage-only sitemap if D1 is unavailable.
    }
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    ''
  ].join('\n');

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300'
    }
  });
}

export async function handleLibraryLlmsTxt(
  libraryBaseUrl: string,
  fxToolBaseUrl: string,
  db?: D1Database
): Promise<Response> {
  const base = cleanBaseUrl(libraryBaseUrl, DEFAULT_LIBRARY_URL);
  const fxBase = cleanBaseUrl(fxToolBaseUrl, DEFAULT_FX_TOOL_URL);

  let totalCount = 0;
  let rows: SeoPackRow[] = [];

  if (db) {
    try {
      const countRow = await db.prepare('SELECT COUNT(*) AS total FROM presets').first<{ total: number }>();
      totalCount = Number(countRow?.total ?? 0);
      const listRes = await db
        .prepare(
          `SELECT id, type, title, description, author_name, config_json, effects_json,
                  has_handle, has_shake, has_lfo, use_count, created_at
           FROM presets
           ORDER BY use_count DESC, created_at DESC
           LIMIT 50`
        )
        .all<SeoPackRow>();
      rows = listRes.results || [];
    } catch {
      rows = [];
    }
  }

  const lines: string[] = [
    '# EP-2350 Presets Library',
    '',
    '> Open community catalog of hardware-validated 4-slot `config.json` vocal effect packs for the Teenage Engineering EP-2350 (Ting) fx microphone. Every pack opens in one click in the EP-2350 FX Tool for live DSP auditioning and USB-C hardware upload. An unofficial fan project: not made by, affiliated with or endorsed by Teenage Engineering.',
    '',
    '## Key Links',
    '',
    `- [EP-2350 Presets Library](${base}/): Search and browse community 4-slot EP-2350 effect packs.`,
    `- [EP-2350 FX Tool Workbench](${fxBase}/): Browser preset editor, DSP audio engine, validator, and USB-C Web Serial loader.`,
    `- [EP-2350 FX Tool Guide](${fxBase}/guide): How to use the FX Tool: every effect and its controls, BUS routing, limits, import/export, saving to the mic, and MCP setup.`,
    `- [EP-2350 Format Guide for LLMs](${fxBase}/llms-full.txt): Full Markdown reference of config.json rules and parameter ranges.`,
    `- [Remote MCP Server](${fxBase}/mcp): Stateless MCP server for Claude, ChatGPT, Claude Code, Cursor, and Gemini CLI.`,
    '',
    '## Public Read-Only JSON API',
    '',
    `- \`GET ${base}/api/presets?q=<query>&sort=popular|newest&limit=24&offset=0\`: Search packs by title, description, author, or effect name.`,
    `- \`GET ${base}/api/presets/<id>\`: Full pack metadata, hardware \`config.json\`, and direct FX Tool share link.`,
    ''
  ];

  if (rows.length > 0) {
    lines.push(`## Published Community Packs (${totalCount || rows.length} total, top ${rows.length} shown)`);
    lines.push('');
    for (const row of rows) {
      const effects = safeParseEffects(row.effects_json);
      const mods = formatModList(row);
      const details: string[] = [];
      if (row.author_name) details.push(`by ${row.author_name}`);
      if (effects.length > 0) details.push(`effects: ${effects.join(', ')}`);
      if (mods.length > 0) details.push(`modulations: ${mods.join(', ')}`);
      const desc = row.description ? ` — ${row.description}` : '';
      const meta = details.length > 0 ? ` (${details.join('; ')})` : '';
      lines.push(`- [${row.title}](${base}/?preset=${encodeURIComponent(row.id)})${meta}${desc}`);
    }
    lines.push('');
  }

  return new Response(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300'
    }
  });
}

function replaceMetaContent(html: string, attr: 'name' | 'property', key: string, content: string): string {
  const escaped = escapeHtml(content);
  const re = new RegExp(`(<meta\\s+[^>]*${attr}="${key}"[^>]*content=")[^"]*(")`, 'i');
  return html.replace(re, `$1${escaped}$2`);
}

function buildPackDescription(row: SeoPackRow, effects: string[]): string {
  const baseDesc = row.description.trim();
  const fxSummary = effects.length > 0 ? `Effects: ${effects.join(', ')}.` : '';
  const authorPart = row.author_name ? `by ${row.author_name}.` : '';
  const combined = [baseDesc || `Community EP-2350 pack ${authorPart}`, fxSummary, 'Open and audition in EP-2350 FX Tool.']
    .filter(Boolean)
    .join(' ');
  return combined.slice(0, 220);
}

export function injectPackMetadataIntoHtml(
  html: string,
  row: SeoPackRow,
  libraryBaseUrl: string,
  fxToolBaseUrl: string
): string {
  const base = cleanBaseUrl(libraryBaseUrl, DEFAULT_LIBRARY_URL);
  const fxBase = cleanBaseUrl(fxToolBaseUrl, DEFAULT_FX_TOOL_URL);
  const packUrl = `${base}/?preset=${encodeURIComponent(row.id)}`;
  const effects = safeParseEffects(row.effects_json);
  const mods = formatModList(row);
  const presetNames = extractPresetNames(row.config_json);
  const pageTitle = `${row.title} — EP-2350 Presets Library`;
  const description = buildPackDescription(row, effects);

  let fxToolUrl = `${fxBase}/`;
  try {
    const parsedConfig = JSON.parse(row.config_json) as Record<string, unknown>;
    fxToolUrl = buildFxToolLink(row.type, parsedConfig, fxBase).fxToolUrl;
  } catch {
    // Keep base workbench URL if JSON cannot be parsed.
  }

  let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(pageTitle)}</title>`);
  out = out.replace(
    /(<link\s+rel="canonical"\s+href=")[^"]*(")/i,
    `$1${escapeHtml(packUrl)}$2`
  );
  out = replaceMetaContent(out, 'name', 'description', description);
  out = replaceMetaContent(out, 'property', 'og:url', packUrl);
  out = replaceMetaContent(out, 'property', 'og:title', pageTitle);
  out = replaceMetaContent(out, 'property', 'og:description', description);
  out = replaceMetaContent(out, 'name', 'twitter:title', pageTitle);
  out = replaceMetaContent(out, 'name', 'twitter:description', description);

  const packJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    name: row.title,
    url: packUrl,
    description,
    author: {
      '@type': 'Person',
      name: row.author_name || 'Anonymous'
    },
    keywords: ['EP-2350', 'Teenage Engineering Ting', ...effects].join(', '),
    isPartOf: {
      '@type': 'CollectionPage',
      name: 'EP-2350 Presets Library',
      url: `${base}/`
    }
  };
  out = out.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/i,
    `<script type="application/ld+json">${escapeJsonForScript(packJsonLd)}</script>`
  );

  const noscriptPackHtml = `<noscript>
      <main style="max-width:760px;margin:2rem auto;padding:1.5rem;font-family:'IBM Plex Mono',monospace;line-height:1.6;color:#16171a;background:#eceae4;border:2px solid #16171a;">
        <h1>${escapeHtml(row.title)} — EP-2350 Effect Pack</h1>
        <p><strong>Author:</strong> ${escapeHtml(row.author_name || 'Anonymous')}</p>
        ${row.description ? `<p>${escapeHtml(row.description)}</p>` : ''}
        ${effects.length > 0 ? `<p><strong>Effects:</strong> ${escapeHtml(effects.join(', '))}</p>` : ''}
        ${mods.length > 0 ? `<p><strong>Modulations:</strong> ${escapeHtml(mods.join(', '))}</p>` : ''}
        ${
          presetNames.length > 0
            ? `<h2>Preset Slots</h2><ol>${presetNames.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ol>`
            : ''
        }
        <ul>
          <li><a href="${escapeHtml(fxToolUrl)}">Open this pack in EP-2350 FX Tool</a></li>
          <li><a href="${escapeHtml(base)}/">Browse all EP-2350 community packs</a></li>
          <li><a href="${escapeHtml(base)}/api/presets/${escapeHtml(encodeURIComponent(row.id))}">Download raw JSON metadata</a></li>
        </ul>
      </main>
    </noscript>`;

  out = out.replace(/<noscript>[\s\S]*?<\/noscript>/i, noscriptPackHtml);
  return out;
}

export function injectCatalogIntoNoscript(html: string, rows: SeoPackRow[], libraryBaseUrl: string): string {
  if (rows.length === 0 || !html.includes(NOSCRIPT_CATALOG_MARKER)) return html;
  const base = cleanBaseUrl(libraryBaseUrl, DEFAULT_LIBRARY_URL);
  const items = rows
    .map((row) => {
      const effects = safeParseEffects(row.effects_json);
      const url = `${base}/?preset=${encodeURIComponent(row.id)}`;
      const fxText = effects.length > 0 ? ` [${effects.join(', ')}]` : '';
      const desc = row.description ? ` — ${row.description}` : '';
      return `<li><a href="${escapeHtml(url)}">${escapeHtml(row.title)}</a> by ${escapeHtml(row.author_name || 'Anonymous')}${escapeHtml(fxText)}${escapeHtml(desc)}</li>`;
    })
    .join('\n          ');

  const section = `<h2>Featured Community Packs</h2>
        <ul>
          ${items}
        </ul>`;
  return html.replace(NOSCRIPT_CATALOG_MARKER, section);
}

export async function enrichLibraryHtmlResponse(
  response: Response,
  requestUrl: URL,
  env: LibraryWorkerEnv
): Promise<Response> {
  const contentType = response.headers.get('content-type') || '';
  if (!response.ok || !contentType.includes('text/html') || !env.DB) {
    return response;
  }

  const libraryBaseUrl = resolveLibraryBaseUrl(requestUrl, env);
  const fxToolBaseUrl = resolveFxToolBaseUrl(env);
  const presetId = (requestUrl.searchParams.get('preset') || '').trim();

  try {
    const html = await response.text();
    let enriched = html;

    if (presetId && /^[a-z0-9_-]{3,40}$/i.test(presetId)) {
      const row = await env.DB.prepare(
        `SELECT id, type, title, description, author_name, config_json, effects_json,
                has_handle, has_shake, has_lfo, use_count, created_at
         FROM presets
         WHERE id = ?`
      )
        .bind(presetId)
        .first<SeoPackRow>();

      if (row) {
        enriched = injectPackMetadataIntoHtml(html, row, libraryBaseUrl, fxToolBaseUrl);
      }
    } else {
      const listRes = await env.DB.prepare(
        `SELECT id, type, title, description, author_name, config_json, effects_json,
                has_handle, has_shake, has_lfo, use_count, created_at
         FROM presets
         ORDER BY use_count DESC, created_at DESC
         LIMIT 20`
      ).all<SeoPackRow>();
      enriched = injectCatalogIntoNoscript(html, listRes.results || [], libraryBaseUrl);
    }

    const headers = new Headers(response.headers);
    headers.delete('content-length');
    return new Response(enriched, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  } catch {
    return response;
  }
}
