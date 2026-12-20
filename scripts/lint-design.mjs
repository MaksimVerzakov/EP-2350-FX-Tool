#!/usr/bin/env node
/**
 * Static design-system and UI hygiene linter (Suites 18–20, see DESIGN.md).
 * Runs standalone via `npm run lint:design` and automatically as part of `npm test`.
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(__filename), '..');

// ============================================================================
// SUITE 18: Design system: type scale and font roles
// ============================================================================
{
  const listTsx = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? listTsx(path.join(dir, d.name)) : d.name.endsWith('.tsx') ? [path.join(dir, d.name)] : []
    );
  const tsxFiles = listTsx(path.join(ROOT_DIR, 'src'));

  // 18a. Only the four te-* sizes from tailwind.config.js (plus the 44px EP logo)
  const twConfig = fs.readFileSync(path.join(ROOT_DIR, 'tailwind.config.js'), 'utf8');
  for (const [name, px] of [['te-xs', '9px'], ['te-sm', '10.5px'], ['te-md', '12px'], ['te-lg', '14px']]) {
    assert.ok(twConfig.includes(`'${name}': '${px}'`), `tailwind.config.js must define ${name} = ${px}`);
  }
  for (const file of tsxFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT_DIR, file);
    const arbitrary = (src.match(/\btext-\[\d+(?:\.\d+)?px\]/g) || []).filter((c) => c !== 'text-[44px]');
    assert.deepStrictEqual(arbitrary, [], `${rel} must use the text-te-* scale, found ${arbitrary.join(', ')}`);
    const stock = src.match(/(?<![\w-])text-(xs|sm|base|lg|[2-9]?xl)\b/g) || [];
    assert.deepStrictEqual(stock, [], `${rel} must use the text-te-* scale, found ${stock.join(', ')}`);
    // 18b. TechnoType Regular has no bold face: bold text must use the Medium or Bold face, not faux bold
    assert.ok(!/font-te-regular[^"`]*font-bold|font-bold[^"`]*font-te-regular/.test(src), `${rel} must not fake bold on TechnoType Regular`);
  }

  // 18c. Card and empty-state titles share one style
  const titleStyle = 'font-te-bold text-te-md uppercase tracking-tight';
  const ledgerSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/PresetLedger.tsx'), 'utf8');
  assert.ok(ledgerSrc.split(titleStyle).length - 1 >= 6, 'effect, modulation and empty-state titles must use the shared title style');

  // 18d. Only the web fonts that are used: IBM Plex Mono 400, 700 and 400 italic; no Inter
  const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
  assert.ok(!indexHtml.includes('family=Inter'), 'index.html must not load Inter');
  assert.ok(indexHtml.includes('IBM+Plex+Mono:ital,wght@0,400;0,700;1,400'), 'index.html must load only the used Plex Mono weights');
}
console.log('✓ Suite 18: Design system (type scale and font roles) verified');

// ============================================================================
// SUITE 19: Design system: colour tokens
// ============================================================================
{
  const tokensSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/theme/tokens.ts'), 'utf8');
  const tokens = [...tokensSrc.matchAll(/^\s*'?([a-z-]+)'?: \{ ting: '(#[0-9a-f]{6})', fx: '(#[0-9a-f]{6})' \}/gm)].map((m) => ({ name: m[1], ting: m[2], fx: m[3] }));
  assert.ok(tokens.length >= 20, `expected the colour token table in tokens.ts, found ${tokens.length}`);

  // 19a. Teenage Engineering orange is the accent in both themes
  const accent = tokens.find((t) => t.name === 'accent');
  assert.ok(accent && accent.ting === '#f15a22' && accent.fx === '#f15a22', 'accent must be #f15a22 in both themes');

  // 19b. CSS variables (both themes) and Tailwind colours match tokens.ts
  const css = fs.readFileSync(path.join(ROOT_DIR, 'src/styles/te-theme.css'), 'utf8');
  const block = (selector) => {
    // the theme selector appears more than once; the token block is the one that defines --te-*
    for (let i = css.indexOf(selector + ' {'); i >= 0; i = css.indexOf(selector + ' {', i + 1)) {
      const body = css.slice(i, css.indexOf('}', i));
      if (body.includes('--te-')) return body;
    }
    assert.fail(`te-theme.css must have a ${selector} block with the --te-* tokens`);
  };
  const fxBlock = block(":root,\nhtml[data-theme='fx']");
  const tingBlock = block("html[data-theme='ting']");
  const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
  const twConfig = fs.readFileSync(path.join(ROOT_DIR, 'tailwind.config.js'), 'utf8');
  for (const t of tokens) {
    assert.ok(fxBlock.includes(`--te-${t.name}: ${channels(t.fx)};`), `FX theme must define --te-${t.name} as ${t.fx}`);
    assert.ok(tingBlock.includes(`--te-${t.name}: ${channels(t.ting)};`), `TING theme must define --te-${t.name} as ${t.ting}`);
    assert.ok(twConfig.includes(`'${t.name}': 'rgb(var(--te-${t.name}) / <alpha-value>)'`), `tailwind.config.js must map te-${t.name}`);
  }

  // 19c. UI components pick colours with tokens, not TING/FX ternaries over raw colours
  // (MicDevice is a drawing of the hardware and keeps its own illustration colours)
  const ternary = /isTing\s*\?\s*(['`])((?:(?!\1).)*?)\1\s*:\s*\1((?:(?!\1).)*?)\1/gs;
  for (const name of ['App.tsx', 'components/PresetLedger.tsx', 'components/TopBanner.tsx', 'components/DeviceConnector.tsx', 'components/AudioPlayerCompact.tsx', 'components/MultiTabBanner.tsx']) {
    const src = fs.readFileSync(path.join(ROOT_DIR, 'src', name), 'utf8');
    const colourTernaries = [...src.matchAll(ternary)].filter((m) => /#[0-9a-fA-F]{6}/.test(m[2] + m[3])).map((m) => m[0].replace(/\s+/g, ' ').slice(0, 80));
    assert.deepStrictEqual(colourTernaries, [], `${name} must use colour tokens instead of TING/FX ternaries`);
  }
}
console.log('✓ Suite 19: Design system (colour tokens) verified');

// ============================================================================
// SUITE 19b: Design system: recipes, DESIGN.md and no off-system styling
// ============================================================================
{
  const listUi = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? listUi(path.join(dir, d.name)) : /\.tsx?$/.test(d.name) ? [path.join(dir, d.name)] : []
    );
  const designMd = fs.readFileSync(path.join(ROOT_DIR, 'DESIGN.md'), 'utf8');
  const recipesSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/theme/recipes.ts'), 'utf8');
  const tokensSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/theme/tokens.ts'), 'utf8');

  assert.ok(fs.readFileSync(path.join(ROOT_DIR, 'AGENTS.md'), 'utf8').includes('DESIGN.md'), 'AGENTS.md must point agents at DESIGN.md');
  for (const [, name] of tokensSrc.matchAll(/^\s*'?([a-z-]+)'?: \{ ting: '#/gm)) {
    assert.ok(designMd.includes(`| \`te-${name}\` |`), `DESIGN.md must list the colour token te-${name}`);
  }
  const recipeNames = [...recipesSrc.matchAll(/^export const ([A-Z_]+) =/gm)].map((m) => m[1]);
  assert.ok(recipeNames.length >= 20, `expected the class recipes in recipes.ts, found ${recipeNames.length}`);
  for (const name of recipeNames) assert.ok(designMd.includes(`\`${name}\``), `DESIGN.md must document the recipe ${name}`);

  const uiIndex = fs.readFileSync(path.join(ROOT_DIR, 'src/components/ui/index.ts'), 'utf8');
  const uiNames = [...uiIndex.matchAll(/export \{([^}]+)\}/g)].flatMap((m) => m[1].split(',').map((n) => n.trim()));
  assert.ok(uiNames.length >= 10, `expected the UI kit exports in src/components/ui/index.ts, found ${uiNames.length}`);
  for (const name of uiNames) assert.ok(designMd.includes(`| \`${name}\``) || designMd.includes(`\`${name}\`, \``) || designMd.includes(`, \`${name}\` |`), `DESIGN.md must document the component ${name}`);
  const HAND_BUILT = [/te-bevel-frame/, /te-ledger-card/, /skew-y-\[45deg\]/, /<(?:div|section|form)\b[^>]*\srole="(?:alert)?dialog"/, /\b(?:BLOCK_CARD|BLOCK_PANEL|DIALOG_BACKDROP)\b/];
  for (const file of listUi(path.join(ROOT_DIR, 'src/components'))) {
    if (file.includes(`${path.sep}ui${path.sep}`)) continue;
    const src = fs.readFileSync(file, 'utf8');
    for (const re of HAND_BUILT) {
      assert.ok(!re.test(src), `${path.relative(ROOT_DIR, file)} hand-builds ${re.source}: use <Block>, <Plate> or <Dialog> from src/components/ui (see DESIGN.md)`);
    }
  }

  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(recipesSrc), 'recipes.ts must not contain raw colours');
  assert.ok(!/(?<![\w-])text-(xs|sm|base|lg|[2-9]?xl)\b|text-\[\d/.test(recipesSrc), 'recipes.ts must use the text-te-* scale');

  const EXEMPT = new Set(['components/MicDevice.tsx', 'components/DeviceConnector.tsx', 'components/Knob.tsx', 'theme/tokens.ts']);
  const CAPS = {
    'components/PresetLedger.tsx': { hex: 23, radius: 4, shadow: 3 },
    'components/TopBanner.tsx': { hex: 11 },
    'components/SamplesPanel.tsx': { shadow: 1 },
    'components/Tooltip.tsx': { shadow: 1 }
  };
  const checks = {
    hex: /#[0-9a-fA-F]{6}\b/g,
    palette: /\b(?:bg|text|border|outline|ring|fill|stroke|divide|from|via|to|decoration|accent|caret|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g,
    radius: /(?<![\w-])rounded(?:-(?:sm|md|lg|xl|2xl|3xl|[trblse]{1,2}(?:-\w+)?|\[[^\]]+\]))?(?=[\s'"`}])/g,
    shadow: /(?<![\w-])(?:drop-)?shadow(?:-(?:sm|md|lg|xl|2xl|inner|\[[^\]]+\]))?(?=[\s'"`}])/g
  };
  for (const file of listUi(path.join(ROOT_DIR, 'src'))) {
    const rel = path.relative(path.join(ROOT_DIR, 'src'), file).split(path.sep).join('/');
    if (EXEMPT.has(rel)) continue;
    const src = fs.readFileSync(file, 'utf8');
    for (const [kind, re] of Object.entries(checks)) {
      const found = src.match(re) || [];
      const cap = (CAPS[rel] && CAPS[rel][kind]) || 0;
      assert.ok(
        found.length <= cap,
        `src/${rel}: ${found.length} off-system ${kind} (${[...new Set(found)].slice(0, 4).join(', ')}), at most ${cap} allowed. Use te-* tokens and the recipes in src/theme/recipes.ts (see DESIGN.md).`
      );
    }
  }
  for (const file of listUi(path.join(ROOT_DIR, 'src'))) {
    const rel = path.relative(path.join(ROOT_DIR, 'src'), file).split(path.sep).join('/');
    if (rel.startsWith('components/ui/') || rel === 'theme/recipes.ts') continue;
    const src = fs.readFileSync(file, 'utf8');
    assert.ok(!/te-btn-3d/.test(src), `src/${rel} hand-builds a 3D key (te-btn-3d). Use Button, Key or Segmented from src/components/ui (see DESIGN.md).`);
  }
}
console.log('✓ Suite 19b: Design system (recipes, DESIGN.md, no off-system styling) verified');

// ============================================================================
// SUITE 20: No blocking browser alert/confirm/prompt dialogs
// ============================================================================
{
  const srcDir = path.join(ROOT_DIR, 'src');
  const files = [];
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
      const full = path.join(dir, d.name);
      if (d.isDirectory()) walk(full);
      else if (/\.(tsx?|jsx?)$/.test(d.name)) files.push(full);
    });
  walk(srcDir);

  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(
      !/(^|[^\w.])(window\.)?(alert|confirm|prompt)\s*\(/m.test(src),
      `${path.relative(ROOT_DIR, f)} must not call alert/confirm/prompt; use the in-app Toast`
    );
  }
}
console.log('✓ Suite 20: No blocking browser alert/confirm/prompt dialogs verified');
