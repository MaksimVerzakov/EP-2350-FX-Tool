#!/usr/bin/env node
/**
 * Generates an idempotent SQL seed file (`library/migrations/0002_seed_official_packs.sql` or a custom --out path)
 * for the 3 official Teenage Engineering EP-2350 preset packs in `packs/`.
 *
 * Usage:
 *   npm run seed:library:sql
 *   npx wrangler d1 execute ep-2350-presets-library --remote --file=library/seed-official.sql
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(__filename), '..');

const OFFICIAL_SEEDS = [
  {
    id: 'te-dub-pack',
    title: 'Dub Sound System Pack',
    description: 'Official 4-slot dub pack featuring tape echo, spring reverb, and sub-heavy filter sweeps.',
    authorName: 'teenage engineering',
    file: 'packs/ep-2350_preset_pack-dub/config.json'
  },
  {
    id: 'te-broken-radio',
    title: 'Broken Radio Pack',
    description: 'Official lo-fi radio static, ring modulation, and crushed megaphone vocal chains.',
    authorName: 'teenage engineering',
    file: 'packs/ep-2350_preset_pack-broken_radio/config.json'
  },
  {
    id: 'te-mysterious',
    title: 'Mysterious Pack',
    description: 'Official dark pitch-shifted harmonies, eerie SSB frequency shifts, and cavernous reverb.',
    authorName: 'teenage engineering',
    file: 'packs/ep-2350_preset_pack-mysterious/config.json'
  }
];

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function extractSignals(packObj) {
  const effects = new Set();
  let hasHandle = 0;
  let hasShake = 0;
  let hasLfo = 0;

  for (const preset of Array.isArray(packObj.presets) ? packObj.presets : []) {
    if (preset.handle && typeof preset.handle === 'object') hasHandle = 1;
    if (preset.shake && typeof preset.shake === 'object') hasShake = 1;
    if (preset.lfo && typeof preset.lfo === 'object') hasLfo = 1;
    for (const fx of Array.isArray(preset.list) ? preset.list : []) {
      const type = typeof fx?.effect === 'string' ? fx.effect.toUpperCase() : '';
      if (!type) continue;
      if (type === 'SAMPLE') {
        const extra = Object.keys(fx).filter((k) => k !== 'effect' && k !== 'BUS' && k !== 'id');
        if (extra.length === 0) continue;
      }
      effects.add(type);
    }
  }

  return {
    effects: Array.from(effects).sort(),
    hasHandle,
    hasShake,
    hasLfo
  };
}

export function generateOfficialSeedSql(nowMs = Date.now()) {
  const lines = [
    '-- Idempotent seed for the 3 official Teenage Engineering EP-2350 preset packs.',
    '-- Safe to run multiple times (uses INSERT OR IGNORE on id & content_hash).',
    ''
  ];

  OFFICIAL_SEEDS.forEach((seed, idx) => {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, seed.file), 'utf8'));
    delete raw.samples; // JSON-only library: always use built-in mic samples
    const canonicalJson = JSON.stringify(raw);
    const contentHash = crypto.createHash('sha256').update(`pack:${canonicalJson}`).digest('hex');
    const signals = extractSignals(raw);
    const createdAt = nowMs - (OFFICIAL_SEEDS.length - idx) * 60_000;

    lines.push(
      `INSERT OR IGNORE INTO presets (` +
        `id, type, title, description, author_name, config_json, content_hash, effects_json, has_handle, has_shake, has_lfo, use_count, created_at, verified` +
        `) VALUES (` +
        [
          sqlString(seed.id),
          sqlString('pack'),
          sqlString(seed.title),
          sqlString(seed.description),
          sqlString(seed.authorName),
          sqlString(canonicalJson),
          sqlString(contentHash),
          sqlString(JSON.stringify(signals.effects)),
          signals.hasHandle,
          signals.hasShake,
          signals.hasLfo,
          0,
          createdAt,
          1
        ].join(', ') +
        `);`
    );
  });

  return `${lines.join('\n')}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const outArgIdx = process.argv.indexOf('--out');
  const outPath =
    outArgIdx >= 0 && process.argv[outArgIdx + 1]
      ? path.resolve(process.cwd(), process.argv[outArgIdx + 1])
      : path.join(ROOT_DIR, 'library/seed-official.sql');
  const sql = generateOfficialSeedSql();
  fs.writeFileSync(outPath, sql, 'utf8');
  console.log(`✓ Wrote official packs D1 seed SQL: ${path.relative(ROOT_DIR, outPath)}`);
}
