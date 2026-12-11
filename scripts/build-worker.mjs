#!/usr/bin/env node
/**
 * Builds the Cloudflare Worker (dist/_worker.js, see src/mcp/worker.ts) and writes the
 * generated SEO/GEO discovery files (robots.txt, sitemap.xml, llms.txt, llms-full.txt) into dist/.
 * `.assetsignore` keeps the Worker bundle itself out of the public static assets.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bundleTs } from './bundle-ts.mjs';

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(__filename), '..');

export const WORKER_ENTRY = 'src/mcp/worker.ts';
export const GEO_DOCS_ENTRY = 'src/seo/geoDocs.ts';
export const GUIDE_ENTRY = 'src/seo/prerenderGuide.tsx';

/**
 * Writes dist/guide.html: the built app shell with the HELP tab (the guide) pre-rendered into it,
 * so /guide is the app's own page and search engines still read the whole guide.
 */
export async function emitGuidePage(outDir = path.join(ROOT_DIR, 'dist')) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ep2350-guide-'));
  const bundleFile = path.join(tmpDir, 'prerenderGuide.mjs');
  try {
    await bundleTs({ rootDir: ROOT_DIR, entry: GUIDE_ENTRY, outFile: bundleFile, platform: 'node' });
    const { renderGuideDocument } = await import(pathToFileURL(bundleFile).href);
    const target = path.join(outDir, 'guide.html');
    fs.writeFileSync(target, renderGuideDocument(fs.readFileSync(path.join(outDir, 'index.html'), 'utf8')), 'utf8');
    return target;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/** The app's tabs with their own path (see src/utils/viewRoute.ts); /guide is written by emitGuidePage. */
export const VIEW_PAGES = ['library', 'editor', 'samples'];

/**
 * Writes dist/library.html, editor.html and samples.html: copies of the app shell, so /library, /editor
 * and /samples load the app (on Cloudflare and on GitHub Pages) and it opens that tab.
 */
export function emitViewPages(outDir = path.join(ROOT_DIR, 'dist')) {
  const shell = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
  return VIEW_PAGES.map((view) => {
    const target = path.join(outDir, `${view}.html`);
    fs.writeFileSync(target, shell, 'utf8');
    return target;
  });
}

export async function emitGeoAssets(outDir = path.join(ROOT_DIR, 'dist')) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ep2350-geo-'));
  const bundleFile = path.join(tmpDir, 'geoDocs.mjs');
  try {
    await bundleTs({ rootDir: ROOT_DIR, entry: GEO_DOCS_ENTRY, outFile: bundleFile, platform: 'node' });
    const { buildGeoAssets } = await import(pathToFileURL(bundleFile).href);
    fs.mkdirSync(outDir, { recursive: true });
    const written = [];
    for (const asset of buildGeoAssets()) {
      const target = path.join(outDir, asset.fileName);
      fs.writeFileSync(target, asset.source, 'utf8');
      written.push(target);
    }
    return written;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export async function buildWorker(outDir = path.join(ROOT_DIR, 'dist')) {
  const workerPath = path.join(outDir, '_worker.js');
  await bundleTs({ rootDir: ROOT_DIR, entry: WORKER_ENTRY, outFile: workerPath, platform: 'neutral' });
  fs.writeFileSync(path.join(outDir, '.assetsignore'), '_worker.js\n', 'utf8');
  const geoFiles = await emitGeoAssets(outDir);
  if (fs.existsSync(path.join(outDir, 'index.html'))) geoFiles.push(await emitGuidePage(outDir), ...emitViewPages(outDir));
  return { workerPath, geoFiles };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const { workerPath, geoFiles } = await buildWorker();
  console.log(`✓ Built Cloudflare Worker: ${path.relative(ROOT_DIR, workerPath)}`);
  console.log(`✓ Emitted SEO/GEO assets: ${geoFiles.map((f) => path.relative(ROOT_DIR, f)).join(', ')}`);
}
