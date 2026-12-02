import { EFFECTS_REGISTRY, MAX_EFFECTS_PER_PRESET, getModDepthConfig } from '../constants/effectsRegistry';
import { TE_GUIDE_URL } from '../mcp/formatGuide';
import type { EffectMeta } from '../types/config';

/**
 * Renders a standalone, zero-JavaScript, crawlable HTML reference & FAQ page (`guide.html`)
 * for the Teenage Engineering EP-2350 (Ting) fx mic and EP-2350 FX Tool.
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

function renderEffectCard(meta: EffectMeta): string {
  const id = `fx-${meta.type.toLowerCase()}`;
  const badge = meta.singleInstance
    ? '<span class="badge badge-warn">At most 1 per preset</span>'
    : '<span class="badge">Repeatable</span>';

  const body =
    meta.params.length === 0
      ? '<p class="muted">No parameters.</p>'
      : `<div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Parameter</th>
                <th>Meaning</th>
                <th>config.json Range</th>
                <th>Default</th>
                <th>Modulation Depth</th>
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
                      ? ` <span class="muted">(${escapeHtml(p.displayScale(p.min))} to ${escapeHtml(p.displayScale(p.max))})</span>`
                      : '';
                  const optionalNote = p.optional
                    ? ' <span class="muted">(optional: omit to keep mic default)</span>'
                    : '';
                  return `<tr>
                    <td><code>${escapeHtml(p.name)}</code></td>
                    <td>${escapeHtml(p.label.toLowerCase())}${optionalNote}</td>
                    <td><code>${escapeHtml(r.min)} .. ${escapeHtml(r.max)}${escapeHtml(unit)}</code>${ends}</td>
                    <td><code>${escapeHtml(r.def)}</code></td>
                    <td><code>${escapeHtml(configDepth(meta.type, p.name))}</code></td>
                  </tr>`;
                })
                .join('\n')}
            </tbody>
          </table>
        </div>`;

  return `<article class="card fx-card" id="${id}">
    <div class="fx-header">
      <h3><code>${escapeHtml(meta.type)}</code> <span class="fx-display">— ${escapeHtml(meta.displayName)}</span></h3>
      ${badge}
    </div>
    <p>${escapeHtml(meta.description)}</p>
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

export function renderGuideHtml(opts: GuidePageOptions): string {
  const base = opts.canonicalAppUrl.replace(/\/+$/, '');
  const guideUrl = `${base}/guide.html`;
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
      :root {
        --bg: #dcdad3;
        --surface: #eceae4;
        --field: #f8f7f3;
        --ink: #16171a;
        --muted: #50535b;
        --rule: #c5c2b9;
        --accent: #f15a22;
      }
      * { box-sizing: border-box; }
      html { scroll-behavior: smooth; }
      body {
        margin: 0;
        background-color: var(--bg);
        background-image:
          linear-gradient(to right, rgba(22, 23, 26, 0.05) 1px, transparent 1px),
          linear-gradient(to bottom, rgba(22, 23, 26, 0.05) 1px, transparent 1px);
        background-size: 25px 25px;
        color: var(--ink);
        font-family: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 14px;
        line-height: 1.65;
      }
      a { color: var(--ink); text-decoration-thickness: 1.5px; text-underline-offset: 2px; }
      a:hover { color: var(--accent); }
      code {
        background: var(--field);
        border: 1px solid var(--rule);
        padding: 0.08rem 0.32rem;
        font-size: 0.92em;
      }
      pre {
        margin: 1rem 0 0;
        padding: 1rem;
        background: var(--ink);
        color: #f4f3ef;
        border: 2px solid var(--ink);
        overflow-x: auto;
        font-size: 12.5px;
        line-height: 1.5;
      }
      pre code {
        background: transparent;
        border: 0;
        padding: 0;
        color: inherit;
      }
      .topbar {
        background: var(--ink);
        color: var(--surface);
        border-bottom: 3px solid var(--ink);
        position: sticky;
        top: 0;
        z-index: 20;
      }
      .topbar-inner {
        max-width: 1020px;
        margin: 0 auto;
        padding: 0.75rem 1.25rem;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 0.75rem;
      }
      .brand {
        display: inline-flex;
        align-items: center;
        gap: 0.6rem;
        color: var(--surface);
        text-decoration: none;
        font-weight: 700;
        letter-spacing: 0.1em;
        text-transform: uppercase;
      }
      .brand:hover { color: #ffffff; }
      .brand-dot {
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: var(--accent);
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .brand-dot::after {
        content: '';
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--ink);
      }
      .top-links {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.6rem;
      }
      .btn {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        padding: 0.45rem 0.85rem;
        border: 2px solid var(--ink);
        background: var(--field);
        color: var(--ink);
        font-weight: 700;
        font-size: 12px;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        text-decoration: none;
        box-shadow: 3px 3px 0 var(--ink);
      }
      .btn:hover { background: var(--accent); color: #ffffff; }
      .btn-accent {
        background: var(--accent);
        color: #ffffff;
        border-color: var(--accent);
        box-shadow: none;
      }
      .btn-accent:hover { background: #d94a16; color: #ffffff; }
      .btn-ghost {
        background: transparent;
        color: var(--surface);
        border-color: rgba(236, 234, 228, 0.35);
        box-shadow: none;
      }
      .btn-ghost:hover { border-color: var(--accent); color: var(--accent); background: transparent; }
      .container {
        max-width: 1020px;
        margin: 0 auto;
        padding: 1.75rem 1.25rem 3.5rem;
        display: flex;
        flex-direction: column;
        gap: 1.5rem;
      }
      .card {
        background: var(--surface);
        border: 2px solid var(--ink);
        box-shadow: 6px 6px 0 var(--ink);
        padding: 1.4rem 1.5rem;
      }
      .kicker {
        display: inline-block;
        background: var(--accent);
        color: #ffffff;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        padding: 0.2rem 0.55rem;
        margin-bottom: 0.75rem;
      }
      h1 {
        margin: 0 0 0.75rem;
        font-family: -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif;
        font-size: clamp(1.9rem, 4vw, 2.75rem);
        line-height: 1.08;
        letter-spacing: -0.025em;
      }
      h2 {
        margin: 0 0 0.85rem;
        padding-bottom: 0.45rem;
        border-bottom: 2px solid var(--ink);
        font-size: 1.05rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }
      h3 {
        margin: 0;
        font-size: 0.98rem;
      }
      p { margin: 0 0 0.75rem; }
      p:last-child { margin-bottom: 0; }
      ul, ol { margin: 0.4rem 0 0; padding-left: 1.35rem; }
      li { margin-bottom: 0.45rem; }
      .lead { font-size: 15px; color: #26282d; max-width: 78ch; }
      .muted { color: var(--muted); }
      .cta-row {
        display: flex;
        flex-wrap: wrap;
        gap: 0.75rem;
        margin-top: 1.1rem;
      }
      .toc-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
        gap: 0.5rem 1.25rem;
        list-style: none;
        padding: 0;
        margin: 0;
      }
      .pill-row {
        display: flex;
        flex-wrap: wrap;
        gap: 0.45rem;
        margin-top: 0.85rem;
      }
      .pill {
        display: inline-block;
        padding: 0.22rem 0.55rem;
        border: 1.5px solid var(--ink);
        background: var(--field);
        font-size: 12px;
        font-weight: 700;
        text-decoration: none;
      }
      .pill:hover { background: var(--ink); color: #ffffff; }
      .table-wrap { overflow-x: auto; margin-top: 0.75rem; }
      table {
        width: 100%;
        border-collapse: collapse;
        background: var(--field);
        border: 1.5px solid var(--ink);
        font-size: 12.5px;
      }
      th, td {
        text-align: left;
        padding: 0.5rem 0.65rem;
        border-bottom: 1px solid var(--rule);
        border-right: 1px solid var(--rule);
        vertical-align: top;
      }
      th {
        background: #e2dfd7;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        font-size: 11px;
      }
      .fx-grid {
        display: flex;
        flex-direction: column;
        gap: 1rem;
      }
      .fx-card {
        box-shadow: 4px 4px 0 var(--ink);
        padding: 1.1rem 1.25rem;
      }
      .fx-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
        margin-bottom: 0.5rem;
      }
      .fx-display { font-weight: 400; color: var(--muted); }
      .badge {
        display: inline-block;
        padding: 0.16rem 0.45rem;
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        border: 1.5px solid var(--ink);
        background: var(--field);
      }
      .badge-warn {
        background: var(--ink);
        color: #ffffff;
      }
      .faq-item {
        padding: 0.85rem 0;
        border-bottom: 1px solid var(--rule);
      }
      .faq-item:last-child { border-bottom: 0; padding-bottom: 0; }
      .faq-item h3 { margin-bottom: 0.35rem; color: var(--ink); }
      footer {
        text-align: center;
        color: var(--muted);
        font-size: 12.5px;
        padding-top: 0.5rem;
      }
      footer a { color: var(--ink); font-weight: 600; }
    </style>
  </head>
  <body>
    <header class="topbar">
      <div class="topbar-inner">
        <a class="brand" href="${escapeHtml(base)}/">
          <span class="brand-dot" aria-hidden="true"></span>
          <span>EP-2350 FX Tool</span>
        </a>
        <nav class="top-links" aria-label="Primary links">
          <a class="btn btn-accent" href="${escapeHtml(base)}/">Open Workbench</a>
          <a class="btn btn-ghost" href="${escapeHtml(libraryUrl)}/">Presets Library</a>
          <a class="btn btn-ghost" href="${escapeHtml(base)}/llms-full.txt">llms-full.txt</a>
          <a class="btn btn-ghost" href="${escapeHtml(githubUrl)}">GitHub</a>
        </nav>
      </div>
    </header>

    <main class="container">
      <section class="card">
        <span class="kicker">Teenage Engineering EP-2350 Ting Reference</span>
        <h1>EP-2350 <code>config.json</code> Format Guide &amp; Effects Reference</h1>
        <p class="lead">
          The Teenage Engineering EP-2350 (Ting) fx microphone loads a single <code>config.json</code> file containing up to
          4 vocal effect presets, dual-bus routing, squeeze-handle / shake / LFO modulations, and custom WAV sample slots.
          This reference documents every hardware rule, parameter range, and modulation depth—synced directly from the
          <a href="${escapeHtml(base)}/">EP-2350 FX Tool</a> editor and validator.
        </p>
        <div class="cta-row">
          <a class="btn" href="${escapeHtml(base)}/">Launch EP-2350 FX Tool →</a>
          <a class="btn" href="${escapeHtml(libraryUrl)}/">Browse Community Packs</a>
          <a class="btn" href="${escapeHtml(TE_GUIDE_URL)}">Official TE EP-2350 Guide</a>
        </div>
      </section>

      <nav class="card" aria-label="Guide sections">
        <h2>Contents</h2>
        <ul class="toc-grid">
          <li><a href="#rules">1. Hardware Rules &amp; Limits</a></li>
          <li><a href="#example">2. Complete config.json Example</a></li>
          <li><a href="#scales">3. Parameter Scales &amp; Buses</a></li>
          <li><a href="#modulations">4. Handle, Shake, LFO &amp; Trigger</a></li>
          <li><a href="#effects">5. All ${effects.length} Hardware Effects</a></li>
          <li><a href="#usb-c">6. Loading Presets via USB-C</a></li>
          <li><a href="#mcp">7. AI Preset Design via MCP</a></li>
          <li><a href="#faq">8. Frequently Asked Questions</a></li>
        </ul>
        <div class="pill-row" aria-label="Jump to effect">
          ${effects
            .map(
              (e) =>
                `<a class="pill" href="#fx-${escapeHtml(e.type.toLowerCase())}">${escapeHtml(e.type)}</a>`
            )
            .join('\n')}
        </div>
      </nav>

      <section class="card" id="rules">
        <h2>1. Hardware Rules &amp; Validation Limits</h2>
        <ol>
          <li><strong>Strict JSON only:</strong> double quotes around every key and string, no comments, and no trailing commas. Invalid JSON prevents the mic from starting.</li>
          <li><strong>Exact case-sensitive names:</strong> effect types are uppercase (<code>DELAY</code>, <code>REVERB</code>, <code>EQUALISER</code> spelled with an <strong>S</strong>). Parameter names are lowercase with hyphens (<code>wet-level</code>, <code>lowpass-cutoff</code>), except <code>EQUALISER</code> parameters which are uppercase: <code>CUTOFF</code>, <code>Q</code>, <code>GAIN</code>.</li>
          <li><strong>Required <code>SAMPLE</code> row:</strong> every preset includes one <code>{ "effect": "SAMPLE" }</code> row marking where trigger-button samples enter the chain. Effects above it process voice only; effects below it process voice and sample together.</li>
          <li><strong>Match <code>trigger.row</code>:</strong> point <code>trigger.row</code> at the zero-based index of the <code>SAMPLE</code> row so the trigger button plays audio.</li>
          <li><strong><code>SAMPLE</code> stays off <code>BUS 2</code>:</strong> omit <code>BUS</code> on the <code>SAMPLE</code> row or set it to <code>1</code>.</li>
          <li><strong>Single-instance effects:</strong> <code>${escapeHtml(singleInstance.join(', '))}</code> can each appear at most once per preset. Other effects may repeat.</li>
          <li><strong>Maximum ${MAX_EFFECTS_PER_PRESET} rows per preset:</strong> the <code>list</code> array cannot exceed ${MAX_EFFECTS_PER_PRESET} entries, <code>SAMPLE</code> included.</li>
          <li><strong>Zero-based row indices:</strong> <code>handle</code>, <code>shake</code>, <code>lfo</code>, and <code>trigger</code> reference rows starting at <code>0</code>.</li>
          <li><strong>Normalized 0..1 knob values:</strong> percentage parameters are stored as fractions (<code>0.5</code> for 50%). Non-percent fields use native units (seconds, Hz, semitones, ratios).</li>
          <li><strong>Up to 4 preset slots:</strong> each preset takes a unique <code>pos</code> from <code>0</code> to <code>3</code>. Omitted slots remain empty (sample playback only).</li>
        </ol>
      </section>

      <section class="card" id="example">
        <h2>2. Complete 4-Preset <code>config.json</code> Example</h2>
        <p>
          A valid pack illustrating distortion/filter chains, dub delay + spring reverb, resonant EQ with LFO modulation, and parallel <code>BUS 1</code> / <code>BUS 2</code> dual-mono routing:
        </p>
        <pre><code>${escapeHtml(EXAMPLE_PACK_JSON)}</code></pre>
      </section>

      <section class="card" id="scales">
        <h2>3. Parameter Scales &amp; Dual-Bus Routing</h2>
        <h3>Cutoff Frequency Mapping</h3>
        <p>
          Normalized cutoffs (<code>cutoff</code>, <code>lowpass-cutoff</code>, <code>highpass-cutoff</code>, and <code>EQUALISER</code> <code>CUTOFF</code>) map logarithmically from 20 Hz to 20 kHz using <code>Hz = 20 × 1000^value</code>:
        </p>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>config.json value</th>
                <th>0.00</th>
                <th>0.25</th>
                <th>0.40</th>
                <th>0.50</th>
                <th>0.60</th>
                <th>0.70</th>
                <th>0.75</th>
                <th>1.00</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Frequency</strong></td>
                <td>20 Hz</td>
                <td>~110 Hz</td>
                <td>~320 Hz</td>
                <td>~630 Hz</td>
                <td>~1.3 kHz</td>
                <td>~2.5 kHz</td>
                <td>~3.6 kHz</td>
                <td>20 kHz</td>
              </tr>
            </tbody>
          </table>
        </div>
        <h3 style="margin-top:1rem;">Other Key Scales &amp; Parallel Buses</h3>
        <ul>
          <li><strong><code>REVERB.time</code></strong>: <code>0..1</code> maps to 0–6 seconds of decay. <strong><code>DELAY.time</code></strong>: direct seconds up to <code>1.1</code> s.</li>
          <li><strong><code>EQUALISER.GAIN</code></strong>: <code>-1..1</code> maps to −15 dB to +15 dB. <strong><code>Q</code></strong>: <code>0..1</code> goes from wide to narrow.</li>
          <li><strong><code>HARMONY.pitch</code></strong>: pitch ratio (<code>2</code> = octave up, <code>1.5</code> = fifth up, <code>0.5</code> = octave down).</li>
          <li><strong><code>SAMPLE.pitch</code> &amp; <code>speed</code></strong>: tape-style pitch in semitones (<code>-24..24</code>) multiplied by playback rate <code>speed</code>.</li>
          <li><strong><code>BALANCE</code></strong>: <code>0</code> = left, <code>0.5</code> = center, <code>1</code> = right.</li>
          <li><strong>Dual Buses (<code>BUS: 1</code> / <code>BUS: 2</code>)</strong>: rows without <code>BUS</code> run in series. Rows tagged with <code>BUS: 1</code> and <code>BUS: 2</code> process the input in parallel and sum at the end; rows without <code>BUS</code> placed afterward process the summed signal.</li>
        </ul>
      </section>

      <section class="card" id="modulations">
        <h2>4. Modulations: Handle, Shake, LFO &amp; Trigger</h2>
        <p>
          Each preset may define at most one <code>handle</code>, <code>shake</code>, <code>lfo</code>, and <code>trigger</code> object.
          <code>depth</code> is added to the target parameter's base value and clamped to its hardware range.
        </p>
        <ul>
          <li><strong><code>handle</code> (Squeeze Lever)</strong>: <code>{ "row", "param", "depth" }</code> shifts the target by <code>depth</code> at full squeeze, or <code>{ "target": "lfo", "param": "speed", "depth" }</code> modulates the LFO speed in Hz.</li>
          <li><strong><code>shake</code> (Accelerometer Kick)</strong>: <code>{ "row", "param", "depth" }</code> kicks the parameter by <code>depth</code> and decays back over ~0.5 s.</li>
          <li><strong><code>lfo</code> (Continuous Oscillator)</strong>: <code>{ "row", "param", "depth", "shape", "speed", "phase?" }</code> with shape <code>sine</code>, <code>square</code>, <code>sawtooth</code>, or <code>random</code>, speed in Hz, and optional <code>phase</code> <code>0..1</code>.</li>
          <li><strong><code>trigger</code> (Sample Button)</strong>: <code>{ "row" }</code> pointing to the preset's <code>SAMPLE</code> row.</li>
        </ul>
      </section>

      <section id="effects">
        <div class="card" style="margin-bottom:1rem;">
          <h2>5. All ${effects.length} EP-2350 Hardware Effects</h2>
          <p>
            Every parameter name, <code>config.json</code> value range, default, and allowed modulation depth supported by the EP-2350 firmware and the <a href="${escapeHtml(base)}/">EP-2350 FX Tool</a> DSP engine:
          </p>
        </div>
        <div class="fx-grid">
          ${effects.map(renderEffectCard).join('\n')}
        </div>
      </section>

      <section class="card" id="usb-c">
        <h2>6. Loading Presets onto the EP-2350 via USB-C</h2>
        <ul>
          <li><strong>Live USB-C Mode (Chrome or Edge on desktop):</strong> Open the <a href="${escapeHtml(base)}/">EP-2350 FX Tool</a>, plug in the mic over USB-C, and click <strong>Connect the mic</strong>. The workbench reads the pack stored on the mic (<strong>ON THE MIC</strong>), tracks slot changes live, and writes updates directly with <strong>SAVE</strong>.</li>
          <li><strong>USB Disk Export (any browser):</strong> Click <strong>EXPORT</strong> to download <code>config.json</code> (or a ZIP with custom WAVs), mount the <code>fx-mic disk</code> volume over USB-C, copy <code>config.json</code> into the root folder, and eject cleanly.</li>
          <li><strong>Single Active Tab:</strong> Only one browser tab communicates with the mic and writes local packs at a time to prevent accidental overwrites.</li>
        </ul>
      </section>

      <section class="card" id="mcp">
        <h2>7. Designing EP-2350 Presets with AI (Remote MCP Server)</h2>
        <p>
          EP-2350 FX Tool runs a stateless, account-free remote MCP server over Streamable HTTP so AI assistants can design, validate, and deliver ready-to-audition preset links:
        </p>
        <pre><code>${escapeHtml(mcpUrl)}</code></pre>
        <ul>
          <li><strong>Claude:</strong> Settings › Connectors › Add custom connector.</li>
          <li><strong>ChatGPT:</strong> Settings › Apps &amp; Connectors › Developer mode › Create.</li>
          <li><strong>CLI / IDE Agents (Claude Code, Cursor, Gemini CLI):</strong> <code>claude mcp add --transport http ep2350 ${escapeHtml(mcpUrl)}</code></li>
        </ul>
        <p style="margin-top:0.75rem;">
          Exposed tools: <code>get_format_guide</code> (schema &amp; effect tables), <code>validate_pack</code> (hardware validation, plain-language summary, and share URL), and <code>search_packs</code> (search verified official &amp; approved community packs in the presets library and fetch full <code>config.json</code> examples).
        </p>
      </section>

      <section class="card" id="faq">
        <h2>8. Frequently Asked Questions</h2>
        ${FAQ_ITEMS.map(
          (item) => `<div class="faq-item">
          <h3>${escapeHtml(item.q)}</h3>
          <p>${escapeHtml(item.a)}</p>
        </div>`
        ).join('\n')}
      </section>

      <footer>
        <p>
          <a href="${escapeHtml(base)}/">EP-2350 FX Tool</a> ·
          <a href="${escapeHtml(libraryUrl)}/">Community Presets Library</a> ·
          <a href="${escapeHtml(base)}/llms.txt">llms.txt</a> ·
          <a href="${escapeHtml(base)}/llms-full.txt">llms-full.txt</a> ·
          <a href="${escapeHtml(githubUrl)}">GitHub</a>
        </p>
        <p class="muted">Community companion workbench for the Teenage Engineering EP-2350 (Ting) fx mic.</p>
      </footer>
    </main>
  </body>
</html>
`;
}
