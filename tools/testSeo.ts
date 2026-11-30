import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { HOST, INDEXNOW_KEY, URLS } from './pingIndexNow';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');

test('SEO & AI discovery files (robots.txt, sitemap.xml, llms.txt, IndexNow, security.txt) are valid', () => {
  // 1. CNAME
  const cname = fs.readFileSync(path.join(PUBLIC_DIR, 'CNAME'), 'utf8').trim();
  assert.equal(cname, HOST);

  // 2. robots.txt
  const robots = fs.readFileSync(path.join(PUBLIC_DIR, 'robots.txt'), 'utf8');
  assert.match(robots, /Host:\s*https:\/\/apex\.arwam\.com/);
  assert.match(robots, /Sitemap:\s*https:\/\/apex\.arwam\.com\/sitemap\.xml/);
  for (const bot of ['Googlebot', 'Bingbot', 'PerplexityBot', 'ChatGPT-User', 'Claude-Web', 'Applebot']) {
    assert.ok(robots.includes(`User-agent: ${bot}`), `robots.txt missing ${bot}`);
  }

  // 3. sitemap.xml
  const sitemap = fs.readFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), 'utf8');
  for (const url of URLS) {
    assert.ok(sitemap.includes(`<loc>${url}</loc>`), `sitemap.xml missing ${url}`);
  }

  // 4. llms.txt
  const llms = fs.readFileSync(path.join(PUBLIC_DIR, 'llms.txt'), 'utf8');
  assert.match(llms, /Mass Effect: Andromeda APEX HQ Patcher/);
  assert.match(llms, /https:\/\/apex\.arwam\.com\//);
  assert.match(llms, /INSTALL_FAILED_NO_MATCHING_ABIS/);

  // 5. IndexNow key file matches pingIndexNow.ts
  assert.match(INDEXNOW_KEY, /^[0-9a-f]{32}$/);
  const keyFile = path.join(PUBLIC_DIR, `${INDEXNOW_KEY}.txt`);
  assert.ok(fs.existsSync(keyFile), `Missing IndexNow key file ${keyFile}`);
  assert.equal(fs.readFileSync(keyFile, 'utf8').trim(), INDEXNOW_KEY);

  // 6. RFC 9116 security.txt
  for (const rel of ['security.txt', '.well-known/security.txt']) {
    const sec = fs.readFileSync(path.join(PUBLIC_DIR, rel), 'utf8');
    assert.match(sec, /Contact:\s*mailto:security@arwam\.com/);
    assert.match(sec, /Canonical:\s*https:\/\/apex\.arwam\.com\/\.well-known\/security\.txt/);
  }

  // 7. Social preview image (1200x630 PNG)
  const ogPath = path.join(PUBLIC_DIR, 'og-preview.png');
  assert.ok(fs.existsSync(ogPath), 'Missing public/og-preview.png');
  const ogBuf = fs.readFileSync(ogPath);
  assert.equal(ogBuf.subarray(0, 4).toString('hex'), '89504e47');
  assert.equal(ogBuf.readUInt32BE(16), 1200, 'og-preview.png width must be 1200');
  assert.equal(ogBuf.readUInt32BE(20), 630, 'og-preview.png height must be 630');

  // 8. index.html metadata, JSON-LD graph, and noscript fallback
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(indexHtml, /rel="canonical"\s+href="https:\/\/apex\.arwam\.com\/"/);
  assert.match(indexHtml, /property="og:image"\s+content="https:\/\/apex\.arwam\.com\/og-preview\.png"/);
  assert.match(indexHtml, /name="twitter:card"\s+content="summary_large_image"/);
  assert.match(indexHtml, /<noscript>/);

  const ldMatch = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(indexHtml);
  assert.ok(ldMatch, 'index.html missing application/ld+json script');
  const ldJson = JSON.parse(ldMatch[1]);
  assert.equal(ldJson['@context'], 'https://schema.org');
  const types = ldJson['@graph'].map((item: { '@type': string }) => item['@type']);
  assert.ok(types.includes('WebApplication'), 'JSON-LD missing WebApplication');
  assert.ok(types.includes('FAQPage'), 'JSON-LD missing FAQPage');

  // 9. GitHub Actions deploy workflow pings IndexNow
  const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'deploy.yml'), 'utf8');
  assert.ok(workflow.includes('npm run indexnow'), 'deploy.yml missing npm run indexnow step');
});
