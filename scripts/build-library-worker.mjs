#!/usr/bin/env node
/**
 * Builds the EP-2350 Presets Library Cloudflare Worker (`library/dist/_worker.js`)
 * from `library/worker/index.ts`. `library/wrangler.jsonc` points at it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleTs } from './bundle-ts.mjs';

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(__filename), '..');

export const LIBRARY_WORKER_ENTRY = 'library/worker/index.ts';

export async function buildLibraryWorker(outDir = path.join(ROOT_DIR, 'library/dist')) {
  const workerPath = path.join(outDir, '_worker.js');
  await bundleTs({
    rootDir: ROOT_DIR,
    entry: LIBRARY_WORKER_ENTRY,
    outFile: workerPath,
    platform: 'neutral'
  });
  fs.writeFileSync(path.join(outDir, '.assetsignore'), '_worker.js\n', 'utf8');
  return { workerPath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const { workerPath } = await buildLibraryWorker();
  console.log(`✓ Built Presets Library Worker: ${path.relative(ROOT_DIR, workerPath)}`);
}
