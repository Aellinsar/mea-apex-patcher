import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDFLARE_ANALYTICS_TOKEN, initCloudflareAnalytics } from '../src/services/analytics';

interface MockScriptElement {
  id?: string;
  defer?: boolean;
  src?: string;
  tag: string;
  attributes: Record<string, string>;
  setAttribute: (key: string, value: string) => void;
}

function createMockDocument(scripts: MockScriptElement[]) {
  return {
    getElementById: (id: string) => scripts.find((s) => s.id === id) || null,
    createElement: (tag: string) => {
      const el: MockScriptElement = {
        tag,
        attributes: {},
        setAttribute(k: string, v: string) {
          this.attributes[k] = v;
        },
      };
      return el;
    },
    head: {
      appendChild: (el: MockScriptElement) => {
        scripts.push(el);
      },
    },
  };
}

test('Cloudflare Analytics Service Suite (apex.arwam.com)', async (t) => {
  await t.test('token constant exists and matches 32-character hexadecimal format', () => {
    assert.ok(CLOUDFLARE_ANALYTICS_TOKEN, 'Token must not be empty');
    assert.strictEqual(typeof CLOUDFLARE_ANALYTICS_TOKEN, 'string');
    assert.strictEqual(CLOUDFLARE_ANALYTICS_TOKEN, '60443bb2a7b040fc929638f3955614d6');
    assert.match(
      CLOUDFLARE_ANALYTICS_TOKEN,
      /^[a-f0-9]{32}$/,
      'Token must be a 32-character lowercase hex string',
    );
  });

  await t.test('does not mount beacon in test or headless environment without document', () => {
    assert.doesNotThrow(() => {
      initCloudflareAnalytics();
    });
  });

  await t.test('guards against execution when isProd is false or in non-PROD mode', () => {
    const scripts: MockScriptElement[] = [];
    const originalDoc = (globalThis as Record<string, unknown>).document;
    try {
      (globalThis as Record<string, unknown>).document = createMockDocument(scripts);
      initCloudflareAnalytics();
      assert.strictEqual(scripts.length, 0, 'No beacon script should be appended in default non-PROD mode');

      initCloudflareAnalytics(false);
      assert.strictEqual(scripts.length, 0, 'No beacon script should be appended when isProd is false');
    } finally {
      (globalThis as Record<string, unknown>).document = originalDoc;
    }
  });

  await t.test('guards against localhost, 127.0.0.1, and dev tunnel execution even in simulated prod', () => {
    const scripts: MockScriptElement[] = [];
    const originalDoc = (globalThis as Record<string, unknown>).document;
    const originalWindow = (globalThis as Record<string, unknown>).window;
    try {
      (globalThis as Record<string, unknown>).document = createMockDocument(scripts);

      for (const hostname of ['localhost', '127.0.0.1', 'box.local', 'apex.aroomwithamoose.com']) {
        (globalThis as Record<string, unknown>).window = { location: { hostname } };
        initCloudflareAnalytics(true);
        assert.strictEqual(scripts.length, 0, `No beacon script should be appended for ${hostname}`);
      }
    } finally {
      (globalThis as Record<string, unknown>).document = originalDoc;
      (globalThis as Record<string, unknown>).window = originalWindow;
    }
  });

  await t.test('successfully mounts beacon with spa: true in production on apex.arwam.com', () => {
    const scripts: MockScriptElement[] = [];
    const originalDoc = (globalThis as Record<string, unknown>).document;
    const originalWindow = (globalThis as Record<string, unknown>).window;
    try {
      (globalThis as Record<string, unknown>).document = createMockDocument(scripts);
      (globalThis as Record<string, unknown>).window = {
        location: { hostname: 'apex.arwam.com' },
      };

      initCloudflareAnalytics(true);
      assert.strictEqual(scripts.length, 1, 'Exactly one beacon script should be mounted');
      assert.strictEqual(scripts[0].id, 'cf-analytics-beacon');
      assert.strictEqual(scripts[0].defer, true);
      assert.strictEqual(scripts[0].src, 'https://static.cloudflareinsights.com/beacon.min.js');

      const beaconData = JSON.parse(scripts[0].attributes['data-cf-beacon']);
      assert.strictEqual(beaconData.token, CLOUDFLARE_ANALYTICS_TOKEN);
      assert.strictEqual(beaconData.spa, true);

      // Verify deduplication: calling again does not append another script
      initCloudflareAnalytics(true);
      assert.strictEqual(scripts.length, 1, 'Duplicate invocation should not append a second script');
    } finally {
      (globalThis as Record<string, unknown>).document = originalDoc;
      (globalThis as Record<string, unknown>).window = originalWindow;
    }
  });
});
