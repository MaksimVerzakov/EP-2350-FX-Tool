import { EFFECTS_REGISTRY, MAX_EFFECTS_PER_PRESET } from '../constants/effectsRegistry';
import { renderFormatGuide, TE_GUIDE_URL } from '../mcp/formatGuide';
import { renderGuideHtml } from './guidePage';

/**
 * Generates crawlable SEO and GEO (Generative Engine Optimization) files for the FX Tool:
 *   - robots.txt
 *   - sitemap.xml
 *   - llms.txt       (concise index following llmstxt.org)
 *   - llms-full.txt  (complete EP-2350 config.json specification from renderFormatGuide)
 *   - guide.html     (static crawlable guide: effects, BUS, limits, import/export, connecting, MCP)
 *
 * All effect metadata and config rules are derived directly from EFFECTS_REGISTRY and
 * src/mcp/formatGuide.ts so published documentation can never drift from the editor.
 */

export const CANONICAL_APP_URL = 'https://ep2350.fans';
export const CANONICAL_GUIDE_URL = `${CANONICAL_APP_URL}/guide`;
export const CANONICAL_MCP_URL = `${CANONICAL_APP_URL}/mcp`;
export const PRESETS_LIBRARY_URL = 'https://library.ep2350.fans';
export const GITHUB_REPO_URL = 'https://github.com/MaksimVerzakov/EP-2350-FX-Tool';

export interface GeoAsset {
  fileName: string;
  contentType: string;
  source: string;
}

export function renderRobotsTxt(canonicalUrl: string = CANONICAL_APP_URL): string {
  const base = canonicalUrl.replace(/\/+$/, '');
  return [
    '# EP-2350 FX Tool — allow search engines and AI search/retrieval crawlers',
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
}

/** The legal pages' "Last updated" dates. Bump with the page. */
export const LEGAL_PAGES_UPDATED: Record<'privacy' | 'terms', string> = {
  privacy: '2026-12-09',
  terms: '2026-12-03'
};

/**
 * The app's views live in the URL hash (`#/library`, `#/editor`), which search engines ignore, so the
 * sitemap lists only real pages. `lastmod` for the app and the guide is the build date: both are
 * rebuilt on every deploy.
 */
export function renderSitemapXml(
  canonicalUrl: string = CANONICAL_APP_URL,
  buildDate: string = new Date().toISOString().slice(0, 10)
): string {
  const base = canonicalUrl.replace(/\/+$/, '');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url>',
    `    <loc>${base}/</loc>`,
    `    <lastmod>${buildDate}</lastmod>`,
    '    <changefreq>weekly</changefreq>',
    '    <priority>1.0</priority>',
    '  </url>',
    '  <url>',
    `    <loc>${base}/guide</loc>`,
    `    <lastmod>${buildDate}</lastmod>`,
    '    <changefreq>weekly</changefreq>',
    '    <priority>0.9</priority>',
    '  </url>',
    ...(['privacy', 'terms'] as const).flatMap((page) => [
      '  <url>',
      `    <loc>${base}/${page}/</loc>`,
      `    <lastmod>${LEGAL_PAGES_UPDATED[page]}</lastmod>`,
      '    <changefreq>yearly</changefreq>',
      '    <priority>0.2</priority>',
      '  </url>'
    ]),
    '</urlset>',
    ''
  ].join('\n');
}

export function renderLlmsTxt(canonicalUrl: string = CANONICAL_APP_URL): string {
  const base = canonicalUrl.replace(/\/+$/, '');
  const effects = Object.values(EFFECTS_REGISTRY);
  const singleInstance = effects.filter((e) => e.singleInstance).map((e) => e.type);
  const effectList = effects.map((e) => `- \`${e.type}\`: ${e.description}`).join('\n');

  return [
    '# EP-2350 FX Tool',
    '',
    '> Free browser preset editor, real-time Web Audio DSP engine, hardware `config.json` validator, USB-C Web Serial loader, and remote MCP server for the Teenage Engineering EP-2350 (Ting) fx microphone. An unofficial fan project: not made by, affiliated with or endorsed by Teenage Engineering.',
    '',
    '## Key Links',
    '',
    `- [EP-2350 FX Tool Web Workbench](${base}/): Build, audition, validate, share, and upload 4-slot effect packs to the EP-2350 fx mic.`,
    `- [EP-2350 FX Tool Guide (HTML)](${base}/guide): How to use the FX Tool: all ${effects.length} effects and their controls, BUS routing, limits, import/export, saving to the mic over USB-C, and MCP setup.`,
    `- [Complete EP-2350 config.json Reference](${base}/llms-full.txt): Full technical specification of every effect, parameter range, modulation depth, bus routing rule, and JSON example.`,
    `- [Remote MCP Server](${base}/mcp): Stateless Streamable HTTP MCP endpoint for Claude, ChatGPT, Claude Code, Cursor, and Gemini CLI.`,
    `- [EP-2350 Community Presets Library](${PRESETS_LIBRARY_URL}/): Browse, search, open, and publish community 4-slot EP-2350 preset packs.`,
    `- [GitHub Repository](${GITHUB_REPO_URL}): Open-source codebase, DSP engine, validator, and official preset packs.`,
    `- [Official Teenage Engineering EP-2350 Guide](${TE_GUIDE_URL}): Hardware overview and official documentation.`,
    '',
    '## Core Capabilities',
    '',
    `- **4-Slot Preset & Dual-Bus Editor**: Edit up to 4 presets per \`config.json\` pack and up to ${MAX_EFFECTS_PER_PRESET} effect rows per preset across serial chains or parallel \`BUS 1\` / \`BUS 2\` routing.`,
    '- **Real-Time Browser Auditioning**: Web Audio DSP engine modeled on the EP-2350 effects with interactive squeeze handle lever, shake trigger, sample trigger, built-in speech/samples, and custom WAV loading.',
    `- **Hardware Validator**: Checks strict JSON, 16-row hardware ceiling, single-instance limits (${singleInstance.join(', ')}), modulation targets/ranges, and required \`SAMPLE\` routing.`,
    '- **USB-C Hardware Sync**: Connect directly in Chrome or Edge via Web Serial (**Connect the mic**) for live parameter control and saving, or export `config.json` to copy onto the `fx-mic` USB disk.',
    `- **Pack Library**: Your packs, the official Teenage Engineering packs and community packs from the [Presets Library](${PRESETS_LIBRARY_URL}/) in one view, with search and in-app submitting.`,
    '- **Instant Account-Free Sharing**: Share full packs or single presets via `#pack=` and `#preset=` URLs.',
    '',
    '## Remote MCP Server for AI Assistants',
    '',
    `Endpoint: \`${base}/mcp\` (Streamable HTTP, stateless, no authentication required).`,
    '',
    '- **Claude**: Settings › Connectors › Add custom connector.',
    '- **ChatGPT**: Settings › Apps & Connectors › Developer mode › Create.',
    `- **CLI / IDE Agents**: \`claude mcp add --transport http ep2350 ${base}/mcp\``,
    '',
    'Exposed MCP tools:',
    '- `get_format_guide`: Returns the complete EP-2350 `config.json` schema, rules, and effect tables.',
    '- `validate_pack`: Validates a pack or single preset, lists exact field-level fixes, summarizes the sound, and returns a clickable web-app share URL.',
    '- `get_example_pack`: Returns one of the three official Teenage Engineering packs (`broken_radio`, `dub`, `mysterious`).',
    '',
    `## Supported EP-2350 Effects (${effects.length})`,
    '',
    effectList,
    ''
  ].join('\n');
}

export function renderLlmsFullTxt(canonicalUrl: string = CANONICAL_APP_URL): string {
  const base = canonicalUrl.replace(/\/+$/, '');
  return [
    renderLlmsTxt(base).trimEnd(),
    '',
    '---',
    '',
    renderFormatGuide({ appUrl: base }).trimEnd(),
    ''
  ].join('\n');
}

export function renderGuidePage(canonicalUrl: string = CANONICAL_APP_URL): string {
  const base = canonicalUrl.replace(/\/+$/, '');
  return renderGuideHtml({
    canonicalAppUrl: base,
    mcpUrl: `${base}/mcp`,
    libraryUrl: PRESETS_LIBRARY_URL,
    githubUrl: GITHUB_REPO_URL
  });
}

export function buildGeoAssets(canonicalUrl: string = CANONICAL_APP_URL): GeoAsset[] {
  return [
    {
      fileName: 'robots.txt',
      contentType: 'text/plain; charset=utf-8',
      source: renderRobotsTxt(canonicalUrl)
    },
    {
      fileName: 'sitemap.xml',
      contentType: 'application/xml; charset=utf-8',
      source: renderSitemapXml(canonicalUrl)
    },
    {
      fileName: 'llms.txt',
      contentType: 'text/plain; charset=utf-8',
      source: renderLlmsTxt(canonicalUrl)
    },
    {
      fileName: 'llms-full.txt',
      contentType: 'text/plain; charset=utf-8',
      source: renderLlmsFullTxt(canonicalUrl)
    },
    {
      fileName: 'guide.html',
      contentType: 'text/html; charset=utf-8',
      source: renderGuidePage(canonicalUrl)
    }
  ];
}
