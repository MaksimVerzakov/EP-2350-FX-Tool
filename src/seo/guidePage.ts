import { EFFECTS_REGISTRY, MAX_EFFECTS_PER_PRESET, getModDepthConfig } from '../constants/effectsRegistry';
import { TE_GUIDE_URL } from '../mcp/formatGuide';
import type { EffectMeta } from '../types/config';

/**
 * Renders the standalone, crawlable HTML reference & FAQ page (`guide.html`) for the Teenage
 * Engineering EP-2350 (Ting) fx mic, in the FX tool's and library's visual system. A small inline
 * script only adds copy buttons and contents highlighting; the page reads fully without it.
 *
 * All effect parameter tables, ranges, defaults, modulation depths, and hardware single-instance
 * constraints are generated directly from EFFECTS_REGISTRY so the guide never drifts from the
 * editor, validator, or MCP server.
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

function configRange(p: EffectMeta['params'][number]) {
  const k = p.unit === '%' ? 0.01 : 1;
  return { min: num(p.min * k), max: num(p.max * k), def: num(p.defaultVal * k) };
}

function configDepth(effect: string, param: string): string {
  const d = getModDepthConfig(effect, param);
  const k = d.isNormalizedPercent ? 0.01 : 1;
  const unit = d.isNormalizedPercent ? '' : ` ${d.unit}`;
  return `${num(d.min * k)} .. ${num(d.max * k)}${unit}`;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** One effect, drawn like an effect block in the FX tool's chain editor. */
function renderEffectCard(meta: EffectMeta, index: number): string {
  const id = `fx-${meta.type.toLowerCase()}`;
  const tag = meta.singleInstance
    ? '<span class="tag tag-accent" title="Single-instance effect">Max 1 per preset</span>'
    : '<span class="tag">Repeatable</span>';

  const body =
    meta.params.length === 0
      ? '<p class="muted fx-empty">No parameters. Place the row where the trigger sample should enter the chain.</p>'
      : `<div class="table-wrap">
          <table class="param-table">
            <thead>
              <tr>
                <th scope="col">Parameter</th>
                <th scope="col">What it does</th>
                <th scope="col">Range</th>
                <th scope="col">Default</th>
                <th scope="col">Mod depth</th>
              </tr>
            </thead>
            <tbody>
              ${meta.params
                .map((p) => {
                  const r = configRange(p);
                  const normalized = p.unit !== '%' && p.unit !== '' && Math.abs(p.max) <= 1 && Math.abs(p.min) <= 1;
                  const unit = p.unit === '%' || normalized ? '' : p.unit ? ` ${p.unit}` : '';
                  const ends =
                    normalized && p.displayScale
                      ? `<span class="cell-note">${escapeHtml(p.displayScale(p.min))} to ${escapeHtml(p.displayScale(p.max))}</span>`
                      : '';
                  const optionalNote = p.optional
                    ? '<span class="cell-note">Optional: omit to keep the mic default.</span>'
                    : '';
                  return `<tr>
                    <th scope="row" data-label="Parameter"><code>${escapeHtml(p.name)}</code></th>
                    <td data-label="What it does">${escapeHtml(p.label.charAt(0) + p.label.slice(1).toLowerCase())}${optionalNote}</td>
                    <td data-label="Range"><span class="num">${escapeHtml(r.min)} .. ${escapeHtml(r.max)}${escapeHtml(unit)}</span>${ends}</td>
                    <td data-label="Default"><span class="num">${escapeHtml(r.def)}</span></td>
                    <td data-label="Mod depth"><span class="num">${escapeHtml(configDepth(meta.type, p.name))}</span></td>
                  </tr>`;
                })
                .join('\n')}
            </tbody>
          </table>
        </div>`;

  return `<article class="fx" id="${id}" aria-labelledby="${id}-h">
    <header class="fx-head">
      <h3 id="${id}-h"><span class="fx-num">${pad2(index + 1)}.</span>${escapeHtml(meta.displayName)}</h3>
      <code class="fx-type">"effect": "${escapeHtml(meta.type)}"</code>
      ${tag}
    </header>
    <p class="fx-desc">${escapeHtml(meta.description)}</p>
    ${body}
  </article>`;
}

const EXAMPLE_PACK_JSON = `{
  "name": "EXAMPLE PACK",
  "presets": [
    {
      "pos": 0,
      "name": "BAD RECEPTION",
      "comment": "broken radio. handle opens the filter, shake adds grit.",
      "list": [
        { "effect": "DIST", "amount": 10.0, "mix": 0.5 },
        { "effect": "LOWPASS", "cutoff": 0.2 },
        { "effect": "SAMPLE" }
      ],
      "handle": { "row": 1, "param": "cutoff", "depth": 0.8 },
      "shake": { "row": 0, "param": "mix", "depth": 0.5 },
      "trigger": { "row": 2 }
    },
    {
      "pos": 1,
      "name": "SPACE ECHO",
      "comment": "dub delay into a spring. handle raises the feedback.",
      "list": [
        { "effect": "DELAY", "time": 0.45, "echo": 0.6, "wet-level": 0.5, "highpass-cutoff": 0.3 },
        { "effect": "REVERB", "time": 0.5, "spring-mix": 0.7, "wet-level": 0.4 },
        { "effect": "SAMPLE" }
      ],
      "handle": { "row": 0, "param": "echo", "depth": 0.3 },
      "shake": { "row": 1, "param": "wet-level", "depth": 0.5 },
      "trigger": { "row": 2 }
    },
    {
      "pos": 2,
      "name": "PRESENCE",
      "comment": "telephone band with an EQ boost that breathes.",
      "list": [
        { "effect": "HIGHPASS", "cutoff": 0.4 },
        { "effect": "EQUALISER", "CUTOFF": 0.62, "Q": 0.6, "GAIN": 0.5 },
        { "effect": "LOWPASS", "cutoff": 0.72 },
        { "effect": "SAMPLE" }
      ],
      "handle": { "row": 1, "param": "CUTOFF", "depth": 0.15 },
      "lfo": { "row": 1, "param": "GAIN", "depth": 0.3, "shape": "sine", "speed": 0.5 },
      "trigger": { "row": 3 }
    },
    {
      "pos": 3,
      "name": "DUAL MONO",
      "comment": "dry voice on the right output, effects on the left. handle adds more effect.",
      "list": [
        { "effect": "BALANCE", "balance": 1.0, "BUS": 2 },
        { "effect": "SAMPLE", "BUS": 1 },
        { "effect": "DELAY", "time": 0.35, "echo": 0.4, "BUS": 1 },
        { "effect": "REVERB", "time": 0.6, "wet-level": 0.5, "BUS": 1 },
        { "effect": "BALANCE", "balance": 0.0, "BUS": 1 },
        { "effect": "BALANCE", "balance": 0.8 }
      ],
      "handle": { "row": 5, "param": "balance", "depth": -0.2 },
      "trigger": { "row": 1 }
    }
  ]
}`;

const FAQ_ITEMS = [
  {
    q: 'Why will my EP-2350 (Ting) not boot after I edit config.json by hand?',
    a: 'The EP-2350 requires strict JSON: double quotes around every key and string, no comments, and no trailing commas. A single syntax mistake or misspelled effect name (such as EQUALIZER instead of EQUALISER) prevents the pack from loading. Paste or import your file into the EP-2350 FX Tool to validate every field before saving.'
  },
  {
    q: 'How do I connect the Teenage Engineering EP-2350 to my browser over USB-C?',
    a: 'Open the EP-2350 FX Tool in Chrome or Edge on desktop, connect the mic via a data-capable USB-C cable, and click Connect the mic. The browser reads the active pack over Web Serial, follows your preset and sample slots live, and lets you write changes directly with SAVE.'
  },
  {
    q: 'Can I stack multiple DELAY, REVERB, HARMONY, or SAMPLE blocks in one preset?',
    a: 'No. DELAY, HARMONY, REVERB, RING, SAMPLE, and SSB are single-instance hardware effects and may appear at most once per preset. Filters (LOWPASS, HIGHPASS), EQUALISER, DIST, and BALANCE can be repeated up to the 16-row hardware limit.'
  },
  {
    q: 'Why does the sample trigger button play nothing in my custom preset?',
    a: 'Every preset needs one { "effect": "SAMPLE" } row on BUS 1 (or with BUS omitted) and a matching "trigger": { "row": <index> } pointing at that zero-based row index. Without trigger.row, pressing the mic trigger button plays no sound.'
  },
  {
    q: 'How do I load my own custom WAV samples onto the EP-2350?',
    a: 'Switch to the SAMPLES tab in the EP-2350 FX Tool to drop WAV files into the four sample slots. The tool inspects sample rate, bit depth, and mono/stereo channels, fits audio into the hardware disk budget, and writes both WAVs and config.json over USB-C or exports a ready-to-copy ZIP.'
  },
  {
    q: 'How can I ask Claude, ChatGPT, or Cursor to design EP-2350 presets for me?',
    a: 'Add https://ep2350.fans/mcp as a remote MCP server in your AI client. Describe the vocal effect you want; the assistant reads the live format guide, checks your pack with validate_pack, and returns a clickable share URL that opens directly in the web workbench.'
  }
];

/** Guide sections, in order: drives the contents list and each block's numbered header plate. */
const SECTIONS = [
  { id: 'rules', short: 'Rules & limits', title: 'Hardware rules & limits' },
  { id: 'example', short: 'Example pack', title: 'Complete config.json example' },
  { id: 'scales', short: 'Scales & buses', title: 'Parameter scales & buses' },
  { id: 'modulations', short: 'Modulation', title: 'Handle, shake, LFO & trigger' },
  { id: 'effects', short: 'Effects', title: 'All hardware effects' },
  { id: 'usb-c', short: 'Load via USB-C', title: 'Loading presets via USB-C' },
  { id: 'mcp', short: 'AI design (MCP)', title: 'Designing presets with AI (MCP)' },
  { id: 'faq', short: 'FAQ', title: 'Frequently asked questions' }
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

/** Normalized cutoff value → frequency, Hz = 20 × 1000^value. */
const CUTOFF_STEPS: ReadonlyArray<readonly [string, string]> = [
  ['0.00', '20 Hz'],
  ['0.25', '~110 Hz'],
  ['0.40', '~320 Hz'],
  ['0.50', '~630 Hz'],
  ['0.60', '~1.3 kHz'],
  ['0.70', '~2.5 kHz'],
  ['0.75', '~3.6 kHz'],
  ['1.00', '20 kHz']
];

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
        headline: 'Teenage Engineering EP-2350 (Ting) config.json Format Guide & Effects Reference',
        description:
          'Complete reference for designing, validating, and loading Teenage Engineering EP-2350 Ting fx mic preset packs: all 11 hardware effects, parameter ranges, modulation depths, dual-bus routing, USB-C Web Serial workflow, and MCP AI setup.',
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
            name: 'EP-2350 Reference & FAQ Guide',
            item: guideUrl
          }
        ]
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQ_ITEMS.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.a
          }
        }))
      }
    ]
  };

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>EP-2350 config.json Format Guide, Effects List &amp; USB-C Manual — EP-2350 FX Tool</title>
    <meta
      name="description"
      content="Complete Teenage Engineering EP-2350 Ting config.json reference: all 11 hardware effects, parameter ranges, modulation depths, dual-bus routing, USB-C Web Serial loading, MCP AI setup, and FAQ."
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
    <meta property="og:title" content="EP-2350 config.json Format Guide &amp; Effects Reference" />
    <meta
      property="og:description"
      content="All 11 Teenage Engineering EP-2350 Ting effects, parameter scales, modulation depths, dual-bus routing, USB-C loading, and MCP setup."
    />
    <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />

    <!-- Twitter / X -->
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="EP-2350 config.json Format Guide &amp; Effects Reference" />
    <meta
      name="twitter:description"
      content="All 11 Teenage Engineering EP-2350 Ting effects, parameter scales, modulation depths, USB-C loading, and MCP AI setup."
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
      .scale { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin: 4px 0 8px; }
      /* Units keep their case: Hz, kHz. */
      .scale .readout { height: 26px; text-transform: none; }
      .formula { font-size: 12px; white-space: nowrap; }

      /* Definition rows (scales, modulations, clients) */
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
      .fx-type { font-size: 11px; background: var(--surface); }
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
      .cell-note { display: block; font-size: 11px; color: var(--muted); }

      /* FAQ */
      .faq { border-top: 1px solid var(--rule); }
      .faq:first-child { border-top: 0; }
      .faq summary {
        display: flex; gap: 12px; align-items: flex-start; padding: 12px 0; cursor: pointer; list-style: none;
        font: 11.5px/1.45 var(--label); letter-spacing: 0.05em; text-transform: uppercase;
      }
      .faq summary::-webkit-details-marker { display: none; }
      .faq summary::before {
        content: '+'; flex: none; width: 19px; height: 19px; display: flex; align-items: center; justify-content: center;
        border: 1px solid var(--edge); font: 700 13px/1 var(--mono); margin-top: -1px;
      }
      .faq[open] summary::before { content: '\\2212'; background: var(--accent); color: #fff; }
      .faq summary:hover { color: var(--accent-deep); }
      .faq p { padding: 0 0 14px 31px; }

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
        .scale { grid-template-columns: repeat(2, minmax(0, 1fr)); }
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
        .param-table tbody th { display: block; padding-bottom: 4px; }
        .param-table tbody th::before { content: none; }
        .param-table tbody th code { font-weight: 700; }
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
                <p class="eyebrow">Teenage Engineering EP-2350 (Ting) reference</p>
                <h1 id="top-h">EP-2350 config.json guide &amp; effects reference</h1>
                <p class="lead">
                  The EP-2350 fx mic loads one <code>config.json</code>: up to four presets, each a chain of effect rows with
                  optional handle, shake and LFO modulation and a trigger sample. This page lists every rule, range and
                  modulation depth. It is generated from the same effect table the
                  <a href="${escapeHtml(base)}/">FX Tool</a> editor and validator use, so the two always agree.
                </p>
                <div class="btn-row">
                  <a class="btn btn-accent" href="${escapeHtml(base)}/">Open the FX Tool</a>
                  <a class="btn" href="${escapeHtml(libraryUrl)}/">Browse community packs</a>
                  <a class="text-link" href="${escapeHtml(TE_GUIDE_URL)}" rel="noopener">Official TE guide ${EXT_ICON}</a>
                </div>
              </div>
              <div class="facts" aria-label="Key limits">
                <div class="fact"><b>4</b><span>Preset slots</span></div>
                <div class="fact"><b>${MAX_EFFECTS_PER_PRESET}</b><span>Rows per preset</span></div>
                <div class="fact"><b>${effects.length}</b><span>Effects</span></div>
                <div class="fact"><b>2</b><span>Parallel buses</span></div>
              </div>
            </div>
          </section>

          ${sectionOpen('rules')}
            <ol class="rules">
              <li><strong>Strict JSON only</strong>Double quotes around every key and string, no comments, no trailing commas. Invalid JSON stops the mic from starting.</li>
              <li><strong>Exact, case-sensitive names</strong>Effect types are uppercase (<code>DELAY</code>, <code>REVERB</code>, and <code>EQUALISER</code> with an <b>S</b>). Parameter names are lowercase with hyphens (<code>wet-level</code>, <code>lowpass-cutoff</code>), except the <code>EQUALISER</code> parameters, which are uppercase: <code>CUTOFF</code>, <code>Q</code>, <code>GAIN</code>.</li>
              <li><strong>One <code>SAMPLE</code> row per preset</strong>It marks where trigger-button samples enter the chain. Effects above it process the voice only; effects below it process voice and sample together.</li>
              <li><strong>Point <code>trigger.row</code> at it</strong>Set <code>trigger.row</code> to the zero-based index of the <code>SAMPLE</code> row, or the trigger button plays nothing.</li>
              <li><strong>Keep <code>SAMPLE</code> off <code>BUS 2</code></strong>Omit <code>BUS</code> on the <code>SAMPLE</code> row or set it to <code>1</code>.</li>
              <li><strong>Single-instance effects</strong><code>${escapeHtml(singleInstance.join(', '))}</code> can each appear at most once per preset. The others may repeat.</li>
              <li><strong>At most ${MAX_EFFECTS_PER_PRESET} rows per preset</strong>The <code>list</code> array holds at most ${MAX_EFFECTS_PER_PRESET} entries, <code>SAMPLE</code> included.</li>
              <li><strong>Rows count from zero</strong><code>handle</code>, <code>shake</code>, <code>lfo</code> and <code>trigger</code> refer to rows starting at <code>0</code>.</li>
              <li><strong>Percentages are 0..1</strong>Percentage parameters are stored as fractions (<code>0.5</code> for 50%). Other fields use native units: seconds, Hz, semitones, ratios.</li>
              <li><strong>Four preset slots</strong>Each preset takes a unique <code>pos</code> from <code>0</code> to <code>3</code>. An omitted slot stays empty and only plays samples.</li>
            </ol>
          ${SECTION_CLOSE}

          ${sectionOpen('example')}
            <p>
              A valid four-preset pack: a distortion and filter chain, dub delay into spring reverb, a resonant EQ moved by the LFO,
              and parallel <code>BUS 1</code> / <code>BUS 2</code> dual-mono routing.
            </p>
            <div class="code">
              <div class="code-head"><span>config.json</span>${copyButton('example-json')}</div>
              <pre id="example-json"><code>${escapeHtml(EXAMPLE_PACK_JSON)}</code></pre>
            </div>
          ${SECTION_CLOSE}

          ${sectionOpen('scales')}
            <h3>Cutoff frequency</h3>
            <p>
              Normalized cutoffs (<code>cutoff</code>, <code>lowpass-cutoff</code>, <code>highpass-cutoff</code> and the
              <code>EQUALISER</code> <code>CUTOFF</code>) map logarithmically from 20 Hz to 20 kHz:
              <code class="formula">Hz = 20 × 1000^value</code>.
            </p>
            <div class="scale" aria-label="Cutoff value to frequency">
              ${CUTOFF_STEPS.map(
                ([v, hz]) => `<div class="readout"><span class="dim">${v}</span><span>${hz}</span></div>`
              ).join('\n              ')}
            </div>
            <h3>Other scales</h3>
            <dl class="defs">
              <div><dt><code>REVERB.time</code></dt><dd><code>0..1</code> maps to 0–6 seconds of decay.</dd></div>
              <div><dt><code>DELAY.time</code></dt><dd>Seconds, up to <code>1.1</code>.</dd></div>
              <div><dt><code>EQUALISER.GAIN</code></dt><dd><code>-1..1</code> maps to −15 dB to +15 dB.</dd></div>
              <div><dt><code>EQUALISER.Q</code></dt><dd><code>0..1</code> goes from wide to narrow.</dd></div>
              <div><dt><code>HARMONY.pitch</code></dt><dd>A pitch ratio: <code>2</code> is an octave up, <code>1.5</code> a fifth up, <code>0.5</code> an octave down.</dd></div>
              <div><dt><code>SAMPLE.pitch</code> / <code>speed</code></dt><dd>Tape-style pitch in semitones (<code>-24..24</code>), multiplied by the playback rate <code>speed</code>.</dd></div>
              <div><dt><code>BALANCE</code></dt><dd><code>0</code> is left, <code>0.5</code> centre, <code>1</code> right.</dd></div>
            </dl>
            <h3>Buses</h3>
            <p>
              Rows without <code>BUS</code> run in series. Rows tagged <code>"BUS": 1</code> and <code>"BUS": 2</code> process the
              input in parallel and are summed at the end; rows without <code>BUS</code> placed after them process the summed signal.
            </p>
          ${SECTION_CLOSE}

          ${sectionOpen('modulations')}
            <p>
              A preset may have one each of <code>handle</code>, <code>shake</code>, <code>lfo</code> and <code>trigger</code>.
              <code>depth</code> is added to the target parameter's value and clamped to its range.
            </p>
            <dl class="defs">
              <div>
                <dt><span class="tag tag-accent">Handle</span><small>Squeeze lever</small></dt>
                <dd><p><code>{ "row", "param", "depth" }</code> moves the target by <code>depth</code> at full squeeze.</p>
                <p><code>{ "target": "lfo", "param": "speed", "depth" }</code> changes the LFO speed in Hz instead.</p></dd>
              </div>
              <div>
                <dt><span class="tag tag-accent">Shake</span><small>Accelerometer</small></dt>
                <dd><code>{ "row", "param", "depth" }</code> kicks the parameter by <code>depth</code>; it falls back over about 0.5 s.</dd>
              </div>
              <div>
                <dt><span class="tag tag-accent">LFO</span><small>Oscillator</small></dt>
                <dd><code>{ "row", "param", "depth", "shape", "speed", "phase" }</code>. Shape is <code>sine</code>, <code>square</code>, <code>sawtooth</code> or <code>random</code>; speed is in Hz; <code>phase</code> (<code>0..1</code>) is optional.</dd>
              </div>
              <div>
                <dt><span class="tag tag-accent">Trigger</span><small>Sample button</small></dt>
                <dd><code>{ "row" }</code>: the index of the preset's <code>SAMPLE</code> row.</dd>
              </div>
            </dl>
          ${SECTION_CLOSE}

          ${sectionOpen('effects')}
            <p>
              Every parameter name with its <code>config.json</code> range, default and allowed modulation depth.
              Values are what you write in the file, not what the mic's display shows.
            </p>
            <div class="fx-list">
              ${effects.map((e, i) => renderEffectCard(e, i)).join('\n')}
            </div>
          ${SECTION_CLOSE}

          ${sectionOpen('usb-c')}
            <dl class="defs">
              <div>
                <dt><span class="tag tag-accent">Live</span><small>Chrome or Edge, desktop</small></dt>
                <dd>Open the <a href="${escapeHtml(base)}/">FX Tool</a>, plug in the mic over USB-C and press <b>Connect the mic</b>. The tool reads the pack on the mic, follows preset and sample changes live, and writes your edits back with <b>SAVE</b>.</dd>
              </div>
              <div>
                <dt><span class="tag">USB disk</span><small>Any browser</small></dt>
                <dd>Press <b>EXPORT</b> to download <code>config.json</code> (or a ZIP that includes your WAVs). Mount the mic's USB disk, copy the file to its root folder, then eject it before unplugging.</dd>
              </div>
              <div>
                <dt><span class="tag">One tab</span><small>Safety</small></dt>
                <dd>Only one browser tab talks to the mic and saves packs at a time, so two tabs can't overwrite each other.</dd>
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
            <h3 style="margin-top:20px">Tools it offers</h3>
            <dl class="defs">
              <div><dt><code>get_format_guide</code></dt><dd>The full schema, rules and effect tables.</dd></div>
              <div><dt><code>validate_pack</code></dt><dd>Checks a pack against the hardware rules and returns a plain-language summary and a share link.</dd></div>
              <div><dt><code>search_packs</code></dt><dd>Searches verified official and approved community packs in the presets library and fetches full <code>config.json</code> examples.</dd></div>
            </dl>
          ${SECTION_CLOSE}

          ${sectionOpen('faq')}
            ${FAQ_ITEMS.map(
              (item) => `<details class="faq">
              <summary>${escapeHtml(item.q)}</summary>
              <p>${escapeHtml(item.a)}</p>
            </details>`
            ).join('\n            ')}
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
        <p>A community guide to the Teenage Engineering EP-2350. Not made by or affiliated with Teenage Engineering.</p>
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
