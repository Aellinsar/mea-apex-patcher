import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { HOST, INDEXNOW_KEY, URLS } from './pingIndexNow';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');

test('SEO, Web App Manifest, oEmbed, 404 & AI discovery suite (apex.arwam.com)', async (t) => {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const robots = fs.readFileSync(path.join(PUBLIC_DIR, 'robots.txt'), 'utf8');
  const sitemap = fs.readFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), 'utf8');
  const llms = fs.readFileSync(path.join(PUBLIC_DIR, 'llms.txt'), 'utf8');
  const llmsFull = fs.readFileSync(path.join(PUBLIC_DIR, 'llms-full.txt'), 'utf8');
  const manifestRaw = fs.readFileSync(path.join(PUBLIC_DIR, 'manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw);
  const oembedRaw = fs.readFileSync(path.join(PUBLIC_DIR, 'oembed.json'), 'utf8');
  const oembed = JSON.parse(oembedRaw);
  const notFoundHtml = fs.readFileSync(path.join(PUBLIC_DIR, '404.html'), 'utf8');
  const security = fs.readFileSync(path.join(PUBLIC_DIR, 'security.txt'), 'utf8');
  const wellKnownSecurity = fs.readFileSync(path.join(PUBLIC_DIR, '.well-known/security.txt'), 'utf8');

  await t.test('1. Zero em-dashes or en-dashes across all SEO and AI discovery files', () => {
    for (const [name, content] of [
      ['index.html', indexHtml],
      ['robots.txt', robots],
      ['sitemap.xml', sitemap],
      ['llms.txt', llms],
      ['llms-full.txt', llmsFull],
      ['manifest.json', manifestRaw],
      ['oembed.json', oembedRaw],
      ['404.html', notFoundHtml],
      ['security.txt', security],
    ] as const) {
      assert.ok(!content.includes('\u2014'), `${name} must not contain em-dash`);
      assert.ok(!content.includes('\u2013'), `${name} must not contain en-dash`);
    }
  });

  await t.test('2. CNAME, robots.txt, sitemap.xml, and IndexNow parity', () => {
    const cname = fs.readFileSync(path.join(PUBLIC_DIR, 'CNAME'), 'utf8').trim();
    assert.equal(cname, HOST);

    assert.match(robots, /Host:\s*https:\/\/apex\.arwam\.com/);
    assert.match(robots, /Sitemap:\s*https:\/\/apex\.arwam\.com\/sitemap\.xml/);
    assert.match(robots, /LLMs-Text:\s*https:\/\/apex\.arwam\.com\/llms\.txt/);
    assert.match(robots, /LLMs-Full-Text:\s*https:\/\/apex\.arwam\.com\/llms-full\.txt/);
    for (const bot of [
      'Googlebot',
      'Google-Extended',
      'Bingbot',
      'GPTBot',
      'ChatGPT-User',
      'OAI-SearchBot',
      'PerplexityBot',
      'Claude-Web',
      'ClaudeBot',
      'Applebot',
      'Applebot-Extended',
    ]) {
      assert.ok(robots.includes(`User-agent: ${bot}`), `robots.txt missing ${bot}`);
    }

    for (const url of URLS) {
      assert.ok(sitemap.includes(`<loc>${url}</loc>`), `sitemap.xml missing ${url}`);
    }

    assert.match(INDEXNOW_KEY, /^[0-9a-f]{32}$/);
    const keyFile = path.join(PUBLIC_DIR, `${INDEXNOW_KEY}.txt`);
    assert.ok(fs.existsSync(keyFile), `Missing IndexNow key file ${keyFile}`);
    assert.equal(fs.readFileSync(keyFile, 'utf8').trim(), INDEXNOW_KEY);

    const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'deploy.yml'), 'utf8');
    assert.ok(workflow.includes('npm run indexnow'), 'deploy.yml missing npm run indexnow step');
  });

  await t.test('3. llms.txt, llms-full.txt, oembed.json, 404.html, and RFC 9116 security.txt', () => {
    assert.match(llms, /Mass Effect: Andromeda APEX HQ Patcher/);
    assert.match(llms, /https:\/\/apex\.arwam\.com\/llms-full\.txt/);
    assert.match(llms, /INSTALL_FAILED_NO_MATCHING_ABIS/);

    assert.match(llmsFull, /targetSdkVersion=34/);
    assert.match(llmsFull, /Team not on mission/);
    assert.match(llmsFull, /25dcc3748bef1eaea67832b295b5c2748e2f5e3ccbd7cd931e3d29f01147ec51/);

    assert.equal(oembed.type, 'rich');
    assert.equal(oembed.provider_name, 'ARWAM');
    assert.equal(oembed.thumbnail_url, 'https://apex.arwam.com/og-preview.png');
    assert.equal(oembed.thumbnail_width, 1200);
    assert.equal(oembed.thumbnail_height, 630);

    assert.match(notFoundHtml, /<meta\s+name="robots"\s+content="noindex,\s*follow"\s*\/>/);
    assert.match(notFoundHtml, /404 NOT FOUND/);

    assert.equal(security.trim(), wellKnownSecurity.trim());
    assert.match(security, /Contact:\s*mailto:security@arwam\.com/);
    assert.match(security, /Canonical:\s*https:\/\/apex\.arwam\.com\/\.well-known\/security\.txt/);
  });

  await t.test('4. SERP description length (90-158 chars), Open Graph, Twitter Cards, and noscript ssr-fallback', () => {
    const descMatch = indexHtml.match(/<meta\s+name="description"\s+content="([^"]+)"/);
    assert.ok(descMatch, 'index.html missing meta description');
    assert.ok(
      descMatch[1].length >= 90 && descMatch[1].length <= 158,
      `meta description length (${descMatch[1].length}) must stay within 90-158 chars`,
    );
    assert.ok(descMatch[1].endsWith('.'), 'meta description must end with a period');

    assert.match(indexHtml, /<meta\s+name="application-name"\s+content="APEX HQ Patcher"/);
    assert.match(indexHtml, /<meta\s+name="apple-mobile-web-app-title"\s+content="APEX HQ Patcher"/);
    assert.match(indexHtml, /rel="canonical"\s+href="https:\/\/apex\.arwam\.com\/"/);
    assert.match(indexHtml, /rel="manifest"\s+href="\.\/manifest\.json"/);
    assert.match(indexHtml, /type="application\/json\+oembed"\s+href="https:\/\/apex\.arwam\.com\/oembed\.json"/);
    assert.match(indexHtml, /href="https:\/\/apex\.arwam\.com\/llms\.txt"/);
    assert.match(indexHtml, /href="https:\/\/apex\.arwam\.com\/llms-full\.txt"/);
    assert.match(indexHtml, /property="og:image"\s+content="https:\/\/apex\.arwam\.com\/og-preview\.png"/);
    assert.match(indexHtml, /name="twitter:card"\s+content="summary_large_image"/);
    assert.match(indexHtml, /<noscript>[\s\S]*?id="ssr-fallback"/);
  });

  await t.test('5. Schema.org JSON-LD @graph (Organization, WebSite, BreadcrumbList, WebApplication, FAQPage)', () => {
    const ldMatch = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(indexHtml);
    assert.ok(ldMatch, 'index.html missing application/ld+json script');
    const ldJson = JSON.parse(ldMatch[1]);
    assert.equal(ldJson['@context'], 'https://schema.org');
    assert.ok(Array.isArray(ldJson['@graph']));
    const types = ldJson['@graph'].map((item: { '@type': string }) => item['@type']);
    for (const requiredType of ['Organization', 'WebSite', 'BreadcrumbList', 'WebApplication', 'FAQPage']) {
      assert.ok(types.includes(requiredType), `JSON-LD @graph missing ${requiredType}`);
    }
  });

  await t.test('6. Web App Manifest icons and wide/narrow screenshot PNG IHDR dimensions', () => {
    assert.equal(manifest.name, 'Mass Effect: Andromeda APEX HQ Patcher');
    assert.equal(manifest.short_name, 'APEX HQ Patcher');
    assert.equal(manifest.display, 'standalone');

    for (const icon of manifest.icons) {
      const iconPath = path.join(PUBLIC_DIR, icon.src.replace(/^\//, ''));
      assert.ok(fs.existsSync(iconPath), `Missing manifest icon ${icon.src}`);
      const buf = fs.readFileSync(iconPath);
      assert.equal(buf.subarray(0, 4).toString('hex'), '89504e47');
      assert.equal(`${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`, icon.sizes);
    }

    assert.ok(manifest.screenshots.some((s: { form_factor: string }) => s.form_factor === 'wide'));
    assert.ok(manifest.screenshots.some((s: { form_factor: string }) => s.form_factor === 'narrow'));
    for (const shot of manifest.screenshots) {
      const shotPath = path.join(PUBLIC_DIR, shot.src.replace(/^\//, ''));
      assert.ok(fs.existsSync(shotPath), `Missing manifest screenshot ${shot.src}`);
      const buf = fs.readFileSync(shotPath);
      assert.equal(buf.subarray(0, 4).toString('hex'), '89504e47');
      assert.equal(`${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`, shot.sizes);
    }
  });
});
