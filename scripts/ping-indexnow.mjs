#!/usr/bin/env node
/**
 * Notifies IndexNow (Bing / ChatGPT Search, Yandex, Naver, Seznam) whenever FX Tool or
 * Presets Library URLs are updated. Reads current URLs directly from each site's live
 * sitemap.xml and submits them using the hosted IndexNow key file (<INDEXNOW_KEY>.txt).
 *
 * Usage: npm run seo:indexnow
 */

export const INDEXNOW_KEY = 'e2350f7a9c4b1d8e6f3a2c9b4d7e1f08';

const SITES = [
  {
    name: 'EP-2350 FX Tool',
    host: 'ep-2350-fx-tool.xam-vz.workers.dev',
    fallbackUrls: [
      'https://ep-2350-fx-tool.xam-vz.workers.dev/',
      'https://ep-2350-fx-tool.xam-vz.workers.dev/guide.html'
    ]
  },
  {
    name: 'EP-2350 Presets Library',
    host: 'ep-2350-presets-library.xam-vz.workers.dev',
    fallbackUrls: ['https://ep-2350-presets-library.xam-vz.workers.dev/']
  }
];

function extractSitemapLocs(xml) {
  const locs = [];
  for (const match of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    locs.push(match[1].replace(/&amp;/g, '&').trim());
  }
  return locs;
}

async function pingSite(site) {
  const origin = `https://${site.host}`;
  const keyLocation = `${origin}/${INDEXNOW_KEY}.txt`;

  // Verify the key file is live before submitting so IndexNow accepts immediately.
  const keyCheck = await fetch(keyLocation);
  if (!keyCheck.ok) {
    console.warn(`⚠ Skipping ${site.name}: key file not yet live (${keyCheck.status} ${keyLocation})`);
    return false;
  }

  let urlList = site.fallbackUrls;
  try {
    const smRes = await fetch(`${origin}/sitemap.xml`);
    if (smRes.ok) {
      const parsed = extractSitemapLocs(await smRes.text());
      if (parsed.length > 0) urlList = parsed;
    }
  } catch {
    // Fall back to default URLs if sitemap fetch fails.
  }

  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      host: site.host,
      key: INDEXNOW_KEY,
      keyLocation,
      urlList
    })
  });

  if (res.ok || res.status === 202) {
    console.log(`✓ IndexNow accepted ${urlList.length} URL(s) for ${site.name} (HTTP ${res.status})`);
    return true;
  }
  console.error(`✗ IndexNow failed for ${site.name}: HTTP ${res.status} ${await res.text()}`);
  return false;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let okCount = 0;
  for (const site of SITES) {
    if (await pingSite(site)) okCount++;
  }
  if (okCount === 0) process.exitCode = 1;
}
