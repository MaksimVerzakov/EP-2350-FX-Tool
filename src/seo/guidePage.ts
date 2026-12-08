import { EFFECTS_REGISTRY, MAX_EFFECTS_PER_PRESET } from '../constants/effectsRegistry';
import { TE_GUIDE_URL } from '../mcp/formatGuide';
import type { EffectMeta } from '../types/config';

/**
 * Renders the standalone, crawlable guide page (`guide.html`, served at /guide) for the EP-2350 FX
 * Tool, in the tool's and library's visual system: effects and their controls, BUS routing, limits,
 * import/export, connecting the mic, and MCP. A small inline script only adds copy buttons and
 * contents highlighting; the page reads fully without it.
 *
 * Effect controls, ranges and defaults come from EFFECTS_REGISTRY and are shown as the editor's
 * knobs display them, so the guide never drifts from the editor.
 */

export interface GuidePageOptions {
  canonicalAppUrl: string;
  mcpUrl: string;
  libraryUrl: string;
  githubUrl: string;
}

const num = (v: number) => String(Math.round(v * 1000) / 1000);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** A control's value as the FX Tool's knob shows it. */
function shown(p: EffectMeta['params'][number], v: number): string {
  if (p.displayScale) return p.displayScale(v);
  const n = num(v);
  return p.unit === '%' ? `${n}%` : p.unit ? `${n} ${p.unit}` : n;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** One effect, drawn like an effect block in the FX tool's chain editor, with its knobs as the editor shows them. */
function renderEffectCard(meta: EffectMeta, index: number): string {
  const id = `fx-${meta.type.toLowerCase()}`;
  const tag = meta.singleInstance
    ? '<span class="tag tag-accent" title="Only one per preset">One per preset</span>'
    : '<span class="tag">Repeatable</span>';

  const body =
    meta.params.length === 0
      ? '<p class="muted fx-empty">No controls. It marks where the trigger-button sample joins the chain: effects above it shape only your voice, effects below it shape your voice and the sample together. A preset without one gets it added at the end when you save or export.</p>'
      : `<div class="table-wrap">
          <table class="param-table">
            <thead>
              <tr>
                <th scope="col">Control</th>
                <th scope="col">Range</th>
                <th scope="col">Default</th>
              </tr>
            </thead>
            <tbody>
              ${meta.params
                .map((p) => {
                  const optionalNote = p.optional ? '<span class="cell-note">Optional: the mic uses its own default until you set it.</span>' : '';
                  return `<tr>
                    <th scope="row" data-label="Control">${escapeHtml(p.label)}${optionalNote}</th>
                    <td data-label="Range"><span class="num">${escapeHtml(shown(p, p.min))} to ${escapeHtml(shown(p, p.max))}</span></td>
                    <td data-label="Default"><span class="num">${escapeHtml(shown(p, p.defaultVal))}</span></td>
                  </tr>`;
                })
                .join('\n')}
            </tbody>
          </table>
        </div>`;

  return `<article class="fx" id="${id}" aria-labelledby="${id}-h">
    <header class="fx-head">
      <h3 id="${id}-h"><span class="fx-num">${pad2(index + 1)}.</span>${escapeHtml(meta.displayName)}</h3>
      ${tag}
    </header>
    <p class="fx-desc">${escapeHtml(meta.description)}</p>
    ${body}
  </article>`;
}

/** Guide sections, in order: drives the contents list and each block's numbered header plate. */
const SECTIONS = [
  { id: 'views', short: 'The app', title: 'Library, editor & samples' },
  { id: 'effects', short: 'Effects', title: 'Effects & their controls' },
  { id: 'bus', short: 'BUS 1 & BUS 2', title: 'How BUS 1 and BUS 2 work' },
  { id: 'limits', short: 'Limits', title: 'Limits' },
  { id: 'import-export', short: 'Import & export', title: 'Import, export & share' },
  { id: 'connect', short: 'Connect the mic', title: 'Connect the mic: save & eject' },
  { id: 'mcp', short: 'AI design (MCP)', title: 'Design presets with AI (MCP)' }
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

/** Opens a numbered content block: raised face, orange header plate with a link to itself. */
function sectionOpen(id: SectionId): string {
  const i = SECTIONS.findIndex((s) => s.id === id);
  const s = SECTIONS[i];
  return `<section class="bevel" id="${s.id}" aria-labelledby="${s.id}-h">
            <div class="face">
              <h2 class="plate" id="${s.id}-h"><span class="plate-num">${pad2(i + 1)}</span><span class="plate-title">${escapeHtml(s.title)}</span><a class="anchor" href="#${s.id}" aria-label="Link to this section">#</a></h2>
              <div class="body">`;
}

const SECTION_CLOSE = `</div>
            </div>
          </section>`;

/** Copy button for a <pre>; hidden until the inline script enables it. */
const copyButton = (targetId: string) =>
  `<button type="button" class="btn btn-ink btn-sm copy" data-target="${targetId}" hidden>Copy</button>`;

const EXT_ICON =
  '<svg class="ext" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M5 2H2v8h8V7M7 2h3v3M10 2 5.5 6.5"/></svg>';

export function renderGuideHtml(opts: GuidePageOptions): string {
  const base = opts.canonicalAppUrl.replace(/\/+$/, '');
  const guideUrl = `${base}/guide`;
  const ogImageUrl = `${base}/og-image.png`;
  const mcpUrl = opts.mcpUrl.replace(/\/+$/, '');
  const libraryUrl = opts.libraryUrl.replace(/\/+$/, '');
  const githubUrl = opts.githubUrl.replace(/\/+$/, '');

  const effects = Object.values(EFFECTS_REGISTRY);
  const singleInstance = effects.filter((e) => e.singleInstance).map((e) => e.type);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'TechArticle',
        headline: 'EP-2350 FX Tool Guide: Effects, BUS Routing, Import/Export, Connecting the Mic & MCP',
        description:
          `Unofficial guide to the EP-2350 FX Tool, a fan-made editor for the Teenage Engineering EP-2350 (Ting) fx mic (not affiliated with Teenage Engineering): all ${effects.length} effects and their controls, BUS 1 / BUS 2 routing, limits, config.json import and export, saving to the mic over USB-C, and designing presets with AI over MCP.`,
        url: guideUrl,
        image: ogImageUrl,
        inLanguage: 'en',
        author: {
          '@type': 'Person',
          name: 'Maksim Verzakov',
          url: 'https://github.com/MaksimVerzakov'
        },
        mainEntityOfPage: guideUrl,
        about: {
          '@type': 'WebApplication',
          name: 'EP-2350 FX Tool',
          url: `${base}/`
        }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'EP-2350 FX Tool',
            item: `${base}/`
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'EP-2350 FX Tool Guide',
            item: guideUrl
          }
        ]
      }
    ]
  };

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>EP-2350 FX Tool Guide: Effects, BUS, Import/Export &amp; MCP</title>
    <meta
      name="description"
      content="Unofficial guide to the EP-2350 FX Tool, a fan-made editor: all ${effects.length} Teenage Engineering EP-2350 (Ting) effects and their controls, BUS 1 / BUS 2 routing, limits, config.json import and export, saving to the mic over USB-C, and AI preset design over MCP."
    />
    <meta
      name="keywords"
      content="EP-2350 config.json, Teenage Engineering Ting guide, EP-2350 effects list, EP-2350 presets, EP-2350 Web Serial, EP-2350 MCP, EQUALISER, DELAY, REVERB, HARMONY, RING, SSB"
    />
    <meta name="author" content="Maksim Verzakov" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
    <meta name="theme-color" content="#f15a22" />
    <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><circle cx='50' cy='50' r='45' fill='%23f15a22'/><circle cx='50' cy='50' r='20' fill='%23000005'/></svg>" />
    <link rel="canonical" href="${escapeHtml(guideUrl)}" />
    <link rel="alternate" type="text/plain" title="LLMs overview" href="${escapeHtml(base)}/llms.txt" />
    <link rel="alternate" type="text/plain" title="EP-2350 full format reference (Markdown)" href="${escapeHtml(base)}/llms-full.txt" />

    <!-- Open Graph -->
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="EP-2350 FX Tool" />
    <meta property="og:url" content="${escapeHtml(guideUrl)}" />
    <meta property="og:title" content="EP-2350 FX Tool Guide: Effects, BUS, Import/Export &amp; MCP" />
    <meta
      property="og:description"
      content="All ${effects.length} EP-2350 (Ting) effects and their controls, BUS routing, limits, import and export, saving to the mic, and MCP setup."
    />
    <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />

    <!-- Twitter / X -->
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="EP-2350 FX Tool Guide: Effects, BUS, Import/Export &amp; MCP" />
    <meta
      name="twitter:description"
      content="All ${effects.length} EP-2350 (Ting) effects and their controls, BUS routing, limits, import and export, saving to the mic, and MCP setup."
    />
    <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />

    <!-- Structured Data -->
    <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>

    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:ital,wght@0,400;0,600;0,700;1,400&display=swap" rel="stylesheet" />

    <style>
      /*
       * Same visual system as the FX tool and the Presets Library (src/styles/te-theme.css, FX theme):
       * grey grid paper, white blocks with a 1px black outline and a 5px 45° bevel, orange header plates,
       * TechnoType for labels and IBM Plex Mono for text and values.
       */
      @font-face { font-family: 'TechnoType-bold'; src: url('fonts/Technotype-Bold.woff2') format('woff2'); font-weight: 700; font-display: swap; }
      @font-face { font-family: 'TechnoType-medium'; src: url('fonts/Technotype-Medium.woff2') format('woff2'); font-weight: 500; font-display: swap; }
      @font-face { font-family: 'TechnoType-regular'; src: url('fonts/Technotype-Regular.woff2') format('woff2'); font-weight: 400; font-display: swap; }

      :root {
        --grid: 25px;
        --grid-line-width: 0.5px;
        --paper: #abb5ba;
        --grid-line: #d7dadb;
        --accent: #f15a22;
        --accent-hover: #ff6b35;
        --accent-deep: #b83d10;
        --edge: #141617;
        --ink: #141617;
        --ink-hover: #232628;
        --muted: #5f6466;
        --surface: #ffffff;
        --canvas: #eceeed;
        --face: #e5e6e6;
        --bevel: #d8dad9;
        --field: #f8f9f8;
        --rule: #e2e4e2;
        --line: #d2d5d2;
        --readout: #e5e6e6;
        --label: 'TechnoType-medium', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif;
        --display: 'TechnoType-bold', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif;
        --mono: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      }
      @media (max-resolution: 1.5dppx) { :root { --grid-line-width: 1px; } }

      * { box-sizing: border-box; }
      html {
        background-color: var(--paper);
        background-image:
          linear-gradient(to right, var(--grid-line) var(--grid-line-width), transparent var(--grid-line-width)),
          linear-gradient(to bottom, var(--grid-line) var(--grid-line-width), transparent var(--grid-line-width));
        background-size: var(--grid) var(--grid);
        scroll-behavior: smooth;
        scroll-padding-top: 20px;
      }
      @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
      body {
        margin: 0;
        color: var(--ink);
        font: 13px/1.7 var(--mono);
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
      }
      a { color: inherit; text-decoration-thickness: 1px; text-underline-offset: 3px; }
      a:hover { color: var(--accent-deep); }
      :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
      p { margin: 0 0 12px; max-width: 74ch; }
      p:last-child { margin-bottom: 0; }
      ul, ol { margin: 0 0 12px; padding-left: 1.4em; }
      li { margin-bottom: 6px; max-width: 72ch; }
      li::marker { color: var(--accent); font-weight: 700; }
      strong { font-weight: 700; }
      code {
        font-family: var(--mono);
        font-size: 0.94em;
        background: var(--field);
        border: 1px solid var(--rule);
        padding: 0 4px;
        overflow-wrap: anywhere;
        /* config.json keys are case-sensitive: never let an uppercase label restyle them. */
        text-transform: none;
        letter-spacing: 0;
      }
      .muted { color: var(--muted); }
      .skip {
        position: absolute; left: 12px; top: -40px; z-index: 50;
        padding: 6px 12px; background: var(--ink); color: #fff;
        font: 11px var(--label); letter-spacing: 0.08em; text-transform: uppercase; text-decoration: none;
      }
      .skip:focus { top: 12px; color: #fff; }

      /* Page frame: the FX tool's 1056px layout width. */
      .page { max-width: 1106px; margin: 0 auto; padding: 50px 25px 75px; }

      /* Raised block: 5px 45° bevel on the right and bottom (te-theme.css .te-bevel-frame). */
      .bevel { position: relative; padding: 0 5px 5px 0; }
      .bevel::before, .bevel::after {
        content: ''; position: absolute; pointer-events: none;
        background: var(--bevel); border: 1px solid var(--edge);
      }
      .bevel::before { left: 2.5px; right: 2.5px; bottom: 0; height: 5px; border-top: 0; transform: skewX(45deg); }
      .bevel::after { top: 2.5px; bottom: 2.5px; right: 0; width: 5px; border-left: 0; transform: skewY(45deg); }
      .face { position: relative; z-index: 1; background: var(--surface); border: 1px solid var(--edge); }

      /* Screw holes in module corners. */
      .screws { position: relative; }
      .screws::before, .screws::after {
        content: ''; position: absolute; top: 7px; width: 11px; height: 11px;
        border: 1px solid rgba(20, 22, 23, 0.4); border-radius: 50%; pointer-events: none;
      }
      .screws::before { left: 7px; }
      .screws::after { right: 7px; }

      /* ---------- Masthead: two 10 x 3 cell modules, as in the FX tool and library ---------- */
      .masthead { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 19px 25px; margin-bottom: 45px; }
      .module { width: 256px; }
      .module .face { display: flex; height: 76px; }
      .logo-ep {
        width: 100px; flex: none; display: flex; align-items: center; justify-content: center;
        background: var(--accent); border-right: 1px solid var(--edge);
        color: var(--readout); font: 44px/1 var(--display); font-family: 'TechnoType-regular', var(--display);
        letter-spacing: -0.02em; -webkit-text-stroke: 0.8px var(--edge); text-decoration: none;
      }
      .logo-ep:hover { color: #fff; }
      .module-col { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .strip { height: 25px; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; border-bottom: 1px solid var(--edge); }
      .strip > * {
        display: flex; align-items: center; justify-content: center; gap: 5px;
        font: 10.5px/1 var(--label); letter-spacing: 0.08em; text-transform: uppercase; text-decoration: none; color: #fff;
      }
      .strip > * + * { border-left: 1px solid var(--edge); }
      .strip-ink { background: var(--ink); }
      a.strip-ink:hover { background: var(--ink-hover); color: #fff; }
      .strip-accent { background: var(--accent); }
      a.strip-accent:hover { background: var(--accent-hover); color: #fff; }
      .module-face {
        flex: 1; display: flex; align-items: center; justify-content: center; padding: 0 24px; background: var(--face);
      }
      .module-face .screws { position: absolute; inset: 0; }
      .module-label { font: 12px/1 var(--label); font-family: 'TechnoType-regular', var(--label); letter-spacing: 0.1em; text-transform: uppercase; }
      .readout {
        width: 100%; height: 24px; display: flex; align-items: center; justify-content: space-between; padding: 0 8px;
        background: var(--ink); border: 1px solid #000; color: #fff;
        font: 700 10.5px/1 var(--mono); letter-spacing: 0.08em; text-transform: uppercase; font-variant-numeric: tabular-nums;
      }
      .readout .dim { color: rgba(255, 255, 255, 0.6); }
      .ext { width: 9px; height: 9px; flex: none; }

      /* ---------- Two-column layout: sticky contents + content ---------- */
      .layout { display: grid; grid-template-columns: 231px minmax(0, 1fr); gap: 25px; align-items: start; }
      .content { display: flex; flex-direction: column; gap: 25px; min-width: 0; }

      /* Header plate on every block: the FX card's orange header. */
      .plate {
        display: flex; align-items: center; gap: 10px; min-height: 26px; margin: 0; padding: 4px 10px;
        background: var(--accent); border-bottom: 1px solid var(--edge); color: #fff;
        font: 11px/1.3 var(--label); letter-spacing: 0.1em; text-transform: uppercase;
      }
      .plate-num {
        flex: none; min-width: 26px; padding: 2px 4px; text-align: center;
        background: var(--ink); color: #fff; font: 700 10px/1.2 var(--mono); letter-spacing: 0.04em;
      }
      .plate-title { flex: 1; }
      .anchor { color: rgba(255, 255, 255, 0.6); text-decoration: none; font-family: var(--mono); font-size: 13px; opacity: 0; transition: opacity 0.12s; }
      .plate:hover .anchor, .anchor:focus-visible { opacity: 1; }
      .anchor:hover { color: #fff; }
      .body { padding: 20px 24px 24px; }
      .body > h3 {
        margin: 24px 0 8px; font: 11px/1.3 var(--label); letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted);
      }
      .body > h3:first-child { margin-top: 0; }

      /* Contents */
      .toc { position: sticky; top: 20px; }
      .toc .face { background: var(--canvas); }
      .toc summary { list-style: none; cursor: default; }
      .toc summary::-webkit-details-marker { display: none; }
      .toc-chevron { display: none; }
      .toc-list { list-style: none; margin: 0; padding: 8px 0; }
      .toc-list li { margin: 0; max-width: none; }
      .toc-list a {
        display: flex; gap: 10px; padding: 5px 12px; text-decoration: none;
        font: 10.5px/1.35 var(--label); letter-spacing: 0.06em; text-transform: uppercase;
        border-left: 3px solid transparent;
      }
      .toc-list a span:first-child { flex: none; width: 18px; color: var(--muted); font: 700 10px/1.45 var(--mono); }
      .toc-list a:hover { background: var(--surface); color: var(--ink); }
      .toc-list a.is-active { border-left-color: var(--accent); background: var(--surface); }
      .toc-list a.is-active span:first-child { color: var(--accent); }
      .toc-fx { border-top: 1px solid var(--line); padding: 10px 12px 12px; }
      .toc-fx-label { display: block; margin-bottom: 8px; font: 9px/1 var(--label); letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); }

      /* Small chips and tags (library effect chips / FX tool modulation tags). */
      .chips { display: flex; flex-wrap: wrap; gap: 5px; }
      .chip, .tag {
        display: inline-flex; align-items: center; height: 19px; padding: 0 6px;
        border: 1px solid var(--edge); background: var(--surface); color: var(--ink);
        font: 9px/1 var(--label); letter-spacing: 0.08em; text-transform: uppercase; text-decoration: none; white-space: nowrap;
      }
      a.chip:hover { background: var(--ink); color: #fff; }
      .tag-accent { background: var(--accent); color: #fff; }

      /* 3D buttons (te-theme.css .te-btn-3d). */
      .btn {
        position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        height: 26px; padding: 0 12px; border: 1px solid var(--edge); cursor: pointer;
        background: var(--face); color: var(--ink); --btn-bevel: #cfd1d0;
        font: 10.5px/1 var(--label); letter-spacing: 0.08em; text-transform: uppercase; text-decoration: none;
        transition: transform 75ms ease, background-color 75ms ease;
      }
      .btn::before, .btn::after { content: ''; position: absolute; pointer-events: none; background: var(--btn-bevel); border: 1px solid var(--edge); }
      .btn::before { left: 0.5px; right: -2.5px; bottom: -4px; height: 3px; border-top: 0; transform: skewX(45deg); }
      .btn::after { top: 0.5px; bottom: -2.5px; right: -4px; width: 3px; border-left: 0; transform: skewY(45deg); }
      .btn:hover { background: #eeefef; color: var(--ink); }
      .btn:active { transform: translate(3px, 3px); }
      .btn:active::before, .btn:active::after { display: none; }
      .btn-accent { background: var(--accent); color: #fff; --btn-bevel: var(--accent-deep); }
      .btn-accent:hover { background: var(--accent-hover); color: #fff; }
      .btn-ink { background: var(--ink); color: #fff; --btn-bevel: #2c3032; }
      .btn-ink:hover { background: var(--ink-hover); color: #fff; }
      .btn-sm { height: 21px; padding: 0 8px; font-size: 9px; }
      .btn-row { display: flex; flex-wrap: wrap; align-items: center; gap: 14px 16px; margin-top: 20px; }
      .text-link { font: 10.5px/1 var(--label); letter-spacing: 0.08em; text-transform: uppercase; display: inline-flex; gap: 5px; align-items: center; }

      /* Intro */
      .intro .body { padding: 24px 24px 26px; }
      .eyebrow { margin: 0 0 10px; font: 10.5px/1 var(--label); letter-spacing: 0.12em; text-transform: uppercase; color: var(--accent-deep); }
      h1 {
        margin: 0 0 14px; font: 30px/1.1 var(--display); letter-spacing: -0.01em; text-transform: uppercase; max-width: 22ch;
      }
      .lead { font-size: 13.5px; }
      .note { margin: 12px 0 0; padding: 6px 0 6px 12px; border-left: 3px solid var(--accent); font-size: 12px; color: var(--muted); }
      .facts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border-top: 1px solid var(--edge); background: var(--canvas); }
      .fact { padding: 10px 14px; }
      .fact + .fact { border-left: 1px solid var(--line); }
      .fact b { display: block; font: 700 20px/1.1 var(--mono); font-variant-numeric: tabular-nums; }
      .fact span { font: 9px/1.3 var(--label); letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); }

      /* Rules list */
      .rules { list-style: none; padding: 0; margin: 0; counter-reset: rule; }
      .rules li { counter-increment: rule; position: relative; padding: 10px 0 10px 40px; margin: 0; border-top: 1px solid var(--rule); max-width: none; }
      .rules li:first-child { border-top: 0; padding-top: 0; }
      .rules li:first-child::before { top: 0; }
      .rules li::before {
        content: counter(rule, decimal-leading-zero); position: absolute; left: 0; top: 10px;
        width: 26px; padding: 1px 0; text-align: center; border: 1px solid var(--edge);
        font: 700 10px/1.5 var(--mono);
      }
      .rules strong { display: block; font: 11px/1.4 var(--label); letter-spacing: 0.06em; text-transform: uppercase; margin-bottom: 2px; }

      /* Code: the FX tool's dark readout */
      .code { margin: 16px 0 0; border: 1px solid var(--edge); }
      .code-head {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        min-height: 31px; padding: 4px 6px 4px 12px; background: var(--face); border-bottom: 1px solid var(--edge);
        font: 10px/1 var(--label); letter-spacing: 0.1em; text-transform: uppercase;
      }
      .code-head .btn { margin-right: 4px; }
      pre {
        margin: 0; padding: 14px 16px; max-height: 520px; overflow: auto;
        background: var(--ink); color: var(--readout); font: 12px/1.6 var(--mono); tab-size: 2;
      }
      pre code { background: none; border: 0; padding: 0; color: inherit; font-size: inherit; overflow-wrap: normal; }
      .copy[data-copied] { background: var(--accent); color: #fff; }

      /* Cutoff readouts */
      /* Units keep their case: Hz, kHz. */

      /* Definition rows */
      .defs { margin: 0; border-top: 1px solid var(--rule); }
      .defs > div { display: grid; grid-template-columns: 168px minmax(0, 1fr); gap: 4px 20px; padding: 10px 0; border-bottom: 1px solid var(--rule); }
      .defs dt { margin: 0; }
      .defs dt .tag { margin-top: 3px; }
      .defs dt small { display: block; margin-top: 4px; font: 9px/1.3 var(--label); letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
      .defs dd { margin: 0; }
      .defs dd p { margin-bottom: 4px; }

      /* Effects */
      .fx-list { display: flex; flex-direction: column; gap: 14px; }
      .fx { border: 1px solid var(--edge); background: var(--surface); scroll-margin-top: 20px; }
      .fx-head {
        display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 8px 12px;
        background: var(--canvas); border-bottom: 1px solid var(--edge);
      }
      .fx-head h3 { margin: 0; flex: 1 1 auto; font: 12px/1.3 var(--label); letter-spacing: 0.08em; text-transform: uppercase; }
      .fx-num { color: var(--accent); margin-right: 8px; }
      .fx-desc { padding: 12px 12px 0; margin: 0 0 10px; }
      .fx-empty { padding: 0 12px 12px; margin: 0; }
      .table-wrap { overflow-x: auto; }
      table { width: 100%; border-collapse: collapse; font-size: 12px; }
      thead th {
        text-align: left; padding: 6px 12px; white-space: nowrap; border-top: 1px solid var(--rule); border-bottom: 1px solid var(--line);
        font: 9px/1.3 var(--label); letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted);
      }
      tbody th, tbody td { text-align: left; font-weight: 400; padding: 7px 12px; border-bottom: 1px solid var(--rule); vertical-align: top; }
      tbody tr:last-child > * { border-bottom: 0; }
      tbody tr:hover { background: var(--field); }
      .num { white-space: nowrap; font-variant-numeric: tabular-nums; }
      .cell-note { display: block; font-size: 11px; color: var(--muted); font-family: var(--mono); letter-spacing: 0; text-transform: none; }
      .param-table tbody th { width: 44%; font: 11px/1.5 var(--label); letter-spacing: 0.06em; text-transform: uppercase; }
      .param-table thead th:nth-child(2) { width: 34%; }
      .steps { margin: 0; padding-left: 22px; }
      .steps li { padding: 4px 0; }
      .steps li::marker { color: var(--accent); font: 700 12px var(--mono); }


      /* Footer */
      footer { margin-top: 50px; text-align: center; font: 9.5px/2 var(--label); letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink); }
      footer nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 18px; }
      footer a { text-decoration: none; border-bottom: 1px solid currentColor; }
      footer a.file { text-transform: none; font-family: var(--mono); letter-spacing: 0; }
      footer p { max-width: none; margin: 8px 0 0; color: #3f4446; }

      .to-top { display: none; }

      /* ---------- Narrow screens ---------- */
      @media (max-width: 899px) {
        .layout { grid-template-columns: minmax(0, 1fr); }
        .toc { position: static; }
        .toc summary { cursor: pointer; }
        .toc-chevron { display: inline; margin-left: auto; font-family: var(--mono); }
        #toc[open] .toc-chevron { transform: rotate(180deg); }
        .to-top {
          display: inline-flex; position: fixed; right: 16px; bottom: 20px; z-index: 30;
        }
        .to-top.is-hidden { display: none; }
      }
      @media (max-width: 639px) {
        .page { padding: 25px 16px 75px; }
        .masthead { margin-bottom: 25px; }
        .module { width: 100%; }
        h1 { font-size: 23px; }
        .body, .intro .body { padding: 16px 16px 18px; }
        .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .fact:nth-child(3) { border-left: 0; }
        .fact:nth-child(n + 3) { border-top: 1px solid var(--line); }
        .defs > div { grid-template-columns: minmax(0, 1fr); }
        .anchor { opacity: 1; }
        /* Parameter tables become one card per parameter. */
        .param-table thead { display: none; }
        .param-table, .param-table tbody, .param-table tr, .param-table th, .param-table td { display: block; width: 100%; }
        .param-table tr { padding: 8px 12px; border-top: 1px solid var(--line); }
        .param-table tbody th, .param-table tbody td { border: 0; padding: 2px 0; display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 10px; }
        .param-table tbody th::before, .param-table tbody td::before {
          content: attr(data-label); font: 9px/1.9 var(--label); letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted);
        }
        .param-table tbody td > * { justify-self: start; }
        .param-table tbody td > .cell-note { grid-column: 2; margin-top: -8px; }
        /* The parameter name is the card's title. */
        .param-table tbody th { display: block; width: 100%; padding-bottom: 4px; }
        .param-table .num { white-space: normal; }
        .param-table tbody th::before { content: none; }
        .rules li { padding-left: 36px; }
      }
    </style>
  </head>
  <body>
    <a class="skip" href="#content">Skip to content</a>
    <div class="page">
      <header class="masthead">
        <div class="module bevel">
          <div class="face">
            <a class="logo-ep screws" href="${escapeHtml(base)}/" aria-label="EP-2350 FX Tool home">EP</a>
            <div class="module-col">
              <div class="strip"><span class="strip-ink">EP-2350 · Ting / FX</span></div>
              <div class="module-face"><span class="screws" aria-hidden="true"></span><span class="module-label">Guide</span></div>
            </div>
          </div>
        </div>
        <nav class="module bevel" aria-label="Site">
          <div class="face" style="flex-direction:column">
            <div class="strip">
              <a class="strip-accent" href="${escapeHtml(base)}/">FX Tool ${EXT_ICON}</a>
              <a class="strip-ink" href="${escapeHtml(libraryUrl)}/">Library ${EXT_ICON}</a>
            </div>
            <div class="module-face">
              <span class="screws" aria-hidden="true"></span>
              <div class="readout"><span class="dim">Effects</span><span>${effects.length} FX</span></div>
            </div>
          </div>
        </nav>
      </header>

      <div class="layout">
        <div class="toc bevel">
        <details id="toc" open>
          <summary class="face" style="display:block">
            <span class="plate">Contents<span class="toc-chevron" aria-hidden="true">▾</span></span>
          </summary>
          <nav class="face" aria-label="Guide sections" style="border-top:0">
            <ol class="toc-list">
              ${SECTIONS.map(
                (s, i) =>
                  `<li><a href="#${s.id}"><span>${pad2(i + 1)}</span><span>${escapeHtml(s.short)}</span></a></li>`
              ).join('\n              ')}
            </ol>
            <div class="toc-fx">
              <span class="toc-fx-label">Jump to effect</span>
              <div class="chips">
                ${effects
                  .map((e) => `<a class="chip" href="#fx-${escapeHtml(e.type.toLowerCase())}">${escapeHtml(e.type)}</a>`)
                  .join('\n                ')}
              </div>
            </div>
          </nav>
        </details>
        </div>

        <main class="content" id="content">
          <section class="intro bevel" aria-labelledby="top-h">
            <div class="face">
              <div class="body">
                <p class="eyebrow">Unofficial · for the Teenage Engineering EP-2350 (Ting)</p>
                <h1 id="top-h">EP-2350 FX Tool guide</h1>
                <p class="lead">
                  How to use the <a href="${escapeHtml(base)}/">FX Tool</a>: what every effect and control does, how the two buses
                  work, the limits to keep in mind, how to import and export packs, how to save to the mic, and how to design presets
                  with an AI assistant.
                </p>
                <p class="note">
                  The FX Tool and this guide are a free, independent fan project. They are not made by, affiliated with or
                  endorsed by Teenage Engineering. For the mic itself, see the official guide.
                </p>
                <div class="btn-row">
                  <a class="btn btn-accent" href="${escapeHtml(base)}/">Open the FX Tool</a>
                  <a class="btn" href="${escapeHtml(libraryUrl)}/">Browse community packs</a>
                  <a class="text-link" href="${escapeHtml(TE_GUIDE_URL)}" rel="noopener">Official TE guide ${EXT_ICON}</a>
                </div>
              </div>
              <div class="facts" aria-label="Key limits">
                <div class="fact"><b>4</b><span>Preset slots</span></div>
                <div class="fact"><b>${MAX_EFFECTS_PER_PRESET}</b><span>Effects per preset</span></div>
                <div class="fact"><b>${effects.length}</b><span>Effects</span></div>
                <div class="fact"><b>2</b><span>Buses</span></div>
              </div>
            </div>
          </section>

          ${sectionOpen('views')}
            <p>
              The top bar of the <a href="${escapeHtml(base)}/">FX Tool</a> has three views. <b>HELP</b> next to them explains the
              tool in short and links back to this guide.
            </p>
            <dl class="defs">
              <div>
                <dt><span class="tag tag-accent">Library</span><small>Start here</small></dt>
                <dd>Your packs, the official Teenage Engineering packs and packs shared in the <a href="${escapeHtml(libraryUrl)}/">Presets Library</a>, with search. Open a pack in the editor, download it or save it straight to the mic. <b>IMPORT</b> and <b>NEW PACK</b> add packs to <b>YOUR PACKS</b>.</dd>
              </div>
              <div>
                <dt><span class="tag tag-accent">Editor</span><small>Shape a pack</small></dt>
                <dd>The 4 presets of the open pack: the effect chain on each bus, and what the handle, a shake and the LFO do. Press <b>PLAY</b> to hear it through the effects.</dd>
              </div>
              <div>
                <dt><span class="tag">Samples</span><small>Needs the mic</small></dt>
                <dd>Swap the mic's 4 sample sounds for your own WAV files. They are converted and fitted into the mic's disk for you.</dd>
              </div>
            </dl>
          ${SECTION_CLOSE}

          ${sectionOpen('effects')}
            <p>
              Add effects to a preset with <b>ADD EFFECT</b> under the chain. Controls are listed as the editor's knobs show them.
              Effects marked <span class="tag tag-accent">One per preset</span> can be used once per preset; the rest can repeat.
            </p>
            <div class="fx-list">
              ${effects.map((e, i) => renderEffectCard(e, i)).join('\n')}
            </div>
          ${SECTION_CLOSE}

          ${sectionOpen('bus')}
            <p>
              Each preset has two lanes, switched with the <b>BUS 1</b> and <b>BUS 2</b> tabs above the chain. Effects run top to
              bottom within a lane, and each effect's bus button moves it to the other lane.
            </p>
            <dl class="defs">
              <div>
                <dt><span class="tag tag-accent">BUS 1</span><small>Main chain</small></dt>
                <dd>Where you build a preset. If BUS 2 is empty, BUS 1 is the whole preset: one chain in series.</dd>
              </div>
              <div>
                <dt><span class="tag">BUS 2</span><small>Parallel chain</small></dt>
                <dd>Add effects here and both buses get the mic signal at the same time. Their outputs are mixed back together.</dd>
              </div>
              <div>
                <dt><span class="tag">MIX</span><small>After both buses</small></dt>
                <dd>Effects with a <b>MIX</b> badge come after both buses and process the mixed signal, for example a final balance.</dd>
              </div>
            </dl>
            <h3 style="margin-top:20px">Example: dry voice on one side, effects on the other</h3>
            <ol class="steps">
              <li>On <b>BUS 2</b>, add a <b>BALANCE</b> turned fully right: your dry voice.</li>
              <li>On <b>BUS 1</b>, add your effects, then a <b>BALANCE</b> turned fully left.</li>
              <li>The left channel now carries the effect and the right channel your dry voice, so you can mix them separately.</li>
            </ol>
          ${SECTION_CLOSE}

          ${sectionOpen('limits')}
            <ol class="rules">
              <li><strong>4 presets per pack</strong>One for each preset slot on the mic. An empty slot plays only samples.</li>
              <li><strong>${MAX_EFFECTS_PER_PRESET} effects per preset</strong>Both buses together, with the <code>SAMPLE</code> row included.</li>
              <li><strong>One of each: ${escapeHtml(singleInstance.join(', '))}</strong>These can be used once per preset, on either bus. The other effects can repeat.</li>
              <li><strong>Keep <code>SAMPLE</code> on BUS 1</strong>The trigger-button sample does not play from BUS 2.</li>
              <li><strong>Samples are WAV only</strong>Files the mic can't play (over 96 kHz, compressed, 32-bit integer, more than two channels) are converted to 16-bit automatically.</li>
              <li><strong>About 1 MB for samples</strong>All four sample slots and the pack share the mic's small disk. The <b>SAMPLES</b> view shows how much is used.</li>
              <li><strong>Connecting needs Chrome or Edge</strong>On a desktop computer. Every other feature, including import and export, works in any browser.</li>
              <li><strong>One tab at a time</strong>Only one FX Tool tab can be open, so two tabs can't overwrite each other's packs.</li>
            </ol>
          ${SECTION_CLOSE}

          ${sectionOpen('import-export')}
            <dl class="defs">
              <div>
                <dt><span class="tag tag-accent">Import</span><small>Load a file</small></dt>
                <dd><b>IMPORT</b> in the library takes a <code>config.json</code>. The tool checks it and adds it to <b>YOUR PACKS</b>. If you already have a pack with that name, choose <b>REPLACE</b> or <b>SAVE AS COPY</b>.</dd>
              </div>
              <div>
                <dt><span class="tag tag-accent">Export</span><small>Download</small></dt>
                <dd>The download button next to the pack name, or on a pack in the library, saves the pack as <code>config.json</code>. If it uses your own samples, you get a ZIP with <code>config.json</code> and the WAV files instead.</dd>
              </div>
              <div>
                <dt><span class="tag">Without USB</span><small>Any browser</small></dt>
                <dd>Plug in the mic so it shows up as a USB drive, copy the exported files to its top folder, then eject the drive before unplugging.</dd>
              </div>
              <div>
                <dt><span class="tag">Share</span><small>Presets Library</small></dt>
                <dd><b>SUBMIT TO LIBRARY</b> next to the pack name publishes it in the <a href="${escapeHtml(libraryUrl)}/">Presets Library</a>, with a name, an author and a description. Packs from the library show up in the FX Tool's library view.</dd>
              </div>
              <div>
                <dt><span class="tag">Your packs</span><small>Kept in this browser</small></dt>
                <dd>Packs you create, import or open from a link are saved in your browser as you edit. Edits to an official pack are kept only when you export it or save it to the mic; then a copy goes to <b>YOUR PACKS</b>.</dd>
              </div>
            </dl>
          ${SECTION_CLOSE}

          ${sectionOpen('connect')}
            <ol class="steps">
              <li>Open the <a href="${escapeHtml(base)}/">FX Tool</a> in Chrome or Edge on a desktop computer.</li>
              <li>Connect the mic with a USB-C cable that carries data, then press <b>CONNECT THE MIC</b> and pick it in the list.</li>
              <li>The pack on the mic opens under <b>ON THE MIC</b>. Switching presets on the mic follows along in the tool.</li>
            </ol>
            <dl class="defs" style="margin-top:16px">
              <div>
                <dt><span class="tag tag-accent">Save</span><small>Write to the mic</small></dt>
                <dd><b>SAVE TO MIC</b> next to the pack name writes the open pack to the mic, along with any of your own samples, and reloads the current preset so you hear it straight away. The tool checks the mic has enough free space first. It is greyed out when the mic already has this pack.</dd>
              </div>
              <div>
                <dt><span class="tag">Eject</span><small>Disconnect</small></dt>
                <dd><b>EJECT</b> in the top bar disconnects the tool from the mic. If the mic also shows up as a USB drive on your computer, eject that drive too before unplugging the cable.</dd>
              </div>
            </dl>
          ${SECTION_CLOSE}

          ${sectionOpen('mcp')}
            <p>
              The FX Tool runs a free remote MCP server, with no account needed. Add it to your AI assistant, describe the sound
              you want, and it designs the pack, checks it, and sends back a link that opens it in the FX Tool.
            </p>
            <div class="code">
              <div class="code-head"><span>Server URL</span>${copyButton('mcp-url')}</div>
              <pre id="mcp-url"><code>${escapeHtml(mcpUrl)}</code></pre>
            </div>
            <h3 style="margin-top:20px">Add it to</h3>
            <dl class="defs">
              <div><dt><span class="tag">Claude</span></dt><dd>Settings › Connectors › Add custom connector.</dd></div>
              <div><dt><span class="tag">ChatGPT</span></dt><dd>Settings › Apps &amp; Connectors › Developer mode › Create.</dd></div>
              <div>
                <dt><span class="tag">Claude Code</span><small>Cursor, Gemini CLI</small></dt>
                <dd>
                  <div class="code" style="margin-top:0">
                    <div class="code-head"><span>Terminal</span>${copyButton('mcp-cli')}</div>
                    <pre id="mcp-cli"><code>claude mcp add --transport http ep2350 ${escapeHtml(mcpUrl)}</code></pre>
                  </div>
                </dd>
              </div>
            </dl>
          ${SECTION_CLOSE}
        </main>
      </div>

      <footer>
        <nav aria-label="Footer">
          <a href="${escapeHtml(base)}/">FX Tool</a>
          <a href="${escapeHtml(libraryUrl)}/">Presets Library</a>
          <a href="${escapeHtml(githubUrl)}">GitHub</a>
          <a class="file" href="${escapeHtml(base)}/llms.txt">llms.txt</a>
          <a class="file" href="${escapeHtml(base)}/llms-full.txt">llms-full.txt</a>
          <a href="${escapeHtml(base)}/privacy/">Privacy</a>
          <a href="${escapeHtml(base)}/terms/">Terms</a>
        </nav>
        <p>Unofficial fan project. Not made by, affiliated with or endorsed by Teenage Engineering. Teenage Engineering, EP-2350 and Ting are trademarks of Teenage Engineering, used here only to say which product the tool works with.</p>
      </footer>
    </div>

    <a class="btn btn-ink btn-sm to-top" href="#top-h" aria-label="Back to top">↑ Top</a>

    <script>
      (function () {
        // Copy buttons: hidden until script runs, so the page still reads cleanly without JavaScript.
        document.querySelectorAll('.copy').forEach(function (btn) {
          btn.hidden = false;
          function flash(label) {
            btn.setAttribute('data-copied', '');
            btn.textContent = label;
            setTimeout(function () { btn.removeAttribute('data-copied'); btn.textContent = 'Copy'; }, 1600);
          }
          btn.addEventListener('click', function () {
            var target = document.getElementById(btn.getAttribute('data-target'));
            if (!target) return;
            // Fallback when the Clipboard API is missing or refused: select the text and try execCommand,
            // so the reader can at least press Cmd/Ctrl+C.
            function fallback() {
              var range = document.createRange();
              range.selectNodeContents(target);
              var sel = window.getSelection();
              sel.removeAllRanges();
              sel.addRange(range);
              var ok = false;
              try { ok = document.execCommand('copy'); } catch (e) {}
              flash(ok ? 'Copied' : 'Selected');
            }
            if (!navigator.clipboard) return fallback();
            navigator.clipboard.writeText(target.textContent.trim()).then(function () { flash('Copied'); }, fallback);
          });
        });

        var toc = document.getElementById('toc');
        var narrow = window.matchMedia('(max-width: 899px)');
        // Wide screens: contents stay open in the sidebar. Narrow screens: collapsed, and closed again after a jump.
        function syncToc() { toc.open = !narrow.matches; }
        syncToc();
        narrow.addEventListener('change', syncToc);
        toc.addEventListener('click', function (e) {
          if (!narrow.matches && e.target.closest('summary')) e.preventDefault();
          if (narrow.matches && e.target.closest('a')) toc.open = false;
        });

        // Highlight the section being read: the last one whose top has passed the upper third of the screen.
        var links = Array.prototype.slice.call(toc.querySelectorAll('.toc-list a'));
        var sections = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
        var toTop = document.querySelector('.to-top');
        var ticking = false;
        function markActive() {
          ticking = false;
          var line = window.innerHeight / 3;
          var atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
          var current = -1;
          sections.forEach(function (el, i) { if (el && el.getBoundingClientRect().top <= line) current = i; });
          if (atEnd) current = sections.length - 1;
          links.forEach(function (a, i) { a.classList.toggle('is-active', i === current); });
          toTop.classList.toggle('is-hidden', window.scrollY < 600);
        }
        window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(markActive); } }, { passive: true });
        markActive();
      })();
    </script>
  </body>
</html>
`;
}
