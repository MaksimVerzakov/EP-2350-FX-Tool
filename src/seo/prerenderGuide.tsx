import { renderToString } from 'react-dom/server';
import { GUIDE_TITLE, HelpView } from '../components/HelpView';
import { EFFECTS_REGISTRY } from '../constants/effectsRegistry';
import { CANONICAL_APP_URL } from './geoDocs';

/**
 * Builds /guide (dist/guide.html) from the built app shell (dist/index.html): the same page as the
 * HELP tab, with the guide pre-rendered into #root and its own title, description, canonical URL and
 * structured data. Search engines read the whole guide without running the app; in a browser the app
 * starts as usual and shows the HELP tab, because the path is /guide.
 */

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function renderGuideMarkup(canonicalUrl: string = CANONICAL_APP_URL): string {
  const base = canonicalUrl.replace(/\/+$/, '');
  return renderToString(<HelpView isDeviceConnected={false} onChangeView={() => undefined} mcpUrl={`${base}/mcp`} />);
}

export function renderGuideDocument(indexHtml: string, canonicalUrl: string = CANONICAL_APP_URL): string {
  const base = canonicalUrl.replace(/\/+$/, '');
  const guideUrl = `${base}/guide`;
  const n = Object.keys(EFFECTS_REGISTRY).length;
  const title = GUIDE_TITLE;
  const description = `Unofficial guide to the EP-2350 FX Tool, a fan-made editor: all ${n} Teenage Engineering EP-2350 (Ting) effects and their controls, BUS 1 / BUS 2 routing, limits, config.json import and export, saving to the mic over USB-C, and AI preset design over MCP.`;
  const social = `All ${n} EP-2350 (Ting) effects and their controls, BUS routing, limits, import and export, saving to the mic, and MCP setup.`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'TechArticle',
        headline: 'EP-2350 FX Tool Guide: Effects, BUS Routing, Import/Export, Connecting the Mic & MCP',
        description,
        url: guideUrl,
        image: `${base}/og-image.png`,
        inLanguage: 'en',
        author: { '@type': 'Person', name: 'Maksim Verzakov', url: 'https://github.com/MaksimVerzakov' },
        mainEntityOfPage: guideUrl,
        about: { '@type': 'WebApplication', name: 'EP-2350 FX Tool', url: `${base}/` }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'EP-2350 FX Tool', item: `${base}/` },
          { '@type': 'ListItem', position: 2, name: 'EP-2350 FX Tool Guide', item: guideUrl }
        ]
      }
    ]
  };

  const steps: Array<[RegExp, string]> = [
    [/<title>[\s\S]*?<\/title>/, `<title>${escapeAttr(title)}</title>`],
    [/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${escapeAttr(description)}$2`],
    [/(<link\s+rel="canonical"\s+href=")[^"]*(")/, `$1${guideUrl}$2`],
    [/(<meta\s+property="og:url"\s+content=")[^"]*(")/, `$1${guideUrl}$2`],
    [/(<meta\s+property="og:type"\s+content=")[^"]*(")/, `$1article$2`],
    [/(<meta\s+property="og:title"\s+content=")[^"]*(")/, `$1${escapeAttr(title)}$2`],
    [/(<meta\s+property="og:description"\s+content=")[^"]*(")/, `$1${escapeAttr(social)}$2`],
    [/(<meta\s+name="twitter:title"\s+content=")[^"]*(")/, `$1${escapeAttr(title)}$2`],
    [/(<meta\s+name="twitter:description"\s+content=")[^"]*(")/, `$1${escapeAttr(social)}$2`],
    [
      /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
      `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
    ],
    // The home page's no-JavaScript summary: the guide itself is the content here.
    [/\s*<noscript>[\s\S]*?<\/noscript>/, ''],
    [/<div id="root"><\/div>/, `<div id="root">${renderGuideMarkup(base)}</div>`]
  ];
  let html = indexHtml;
  for (const [pattern, replacement] of steps) {
    if (!pattern.test(html)) throw new Error(`[prerender-guide] index.html has no match for ${pattern}`);
    html = html.replace(pattern, replacement);
  }
  return html;
}
