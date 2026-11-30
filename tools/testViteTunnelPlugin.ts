import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import {
  createAdaptiveWarpSessionTracker,
  isIpAllowed,
  isIpInCidr,
  maskIpForLog,
  normalizeIpv6,
} from './tunnel/ipMatcher.ts';
import { validateConfinedTunnelFilePath } from './tunnel/runNet.ts';
import {
  createDynamicHmrPlugin,
  createTunnelSecurityMiddleware,
  createTunnelSecurityPlugin,
  resolveAllowedHosts,
} from './tunnel/viteTunnelPlugin.ts';

function createMockContext(params: {
  url: string;
  headers?: Record<string, string>;
  method?: string;
  remoteAddress?: string;
}) {
  let socketDestroyed = false;
  let endedBody: string | null = null;
  let nextCalled = false;
  const responseHeaders = new Map<string, string>();

  const req = {
    url: params.url,
    method: params.method ?? 'GET',
    headers: params.headers ?? {},
    socket: {
      remoteAddress: params.remoteAddress ?? '127.0.0.1',
      destroy() {
        socketDestroyed = true;
      },
    },
  } as unknown as IncomingMessage;

  const res = {
    statusCode: 200,
    setHeader(key: string, val: string) {
      responseHeaders.set(key.toLowerCase(), String(val));
    },
    end(body?: string) {
      endedBody = body ?? '';
    },
  } as unknown as ServerResponse;

  const next = () => {
    nextCalled = true;
  };

  return {
    req,
    res,
    next,
    get socketDestroyed() {
      return socketDestroyed;
    },
    get endedBody() {
      return endedBody;
    },
    get nextCalled() {
      return nextCalled;
    },
    responseHeaders,
  };
}

describe('Cloudflare Tunnel, La Liga Match-Day WARP & Fail-Closed Vite Plugin', () => {
  const repoRoot = path.resolve(import.meta.dirname, '..');

  test('ipMatcher validates IPv4/IPv6 CIDRs, /64 prefixes, and masks logs cleanly', () => {
    assert.equal(normalizeIpv6('2a09:bac5:1234::1'), '2a09:bac5:1234:0000:0000:0000:0000:0001');
    assert.equal(isIpInCidr('2a09:bac5:4321::99', '2a09:bac0::/28'), true);
    assert.equal(isIpInCidr('2a09:bad0::1', '2a09:bac0::/28'), false);
    assert.equal(isIpInCidr('104.28.195.42', '104.28.0.0/16'), true);
    assert.equal(isIpAllowed('2001:db8:abcd:0012::ff', ['2001:db8:abcd:12::1']), true);
    assert.equal(maskIpForLog('198.51.100.42'), '198.51.x.x');
    assert.equal(maskIpForLog('2a09:bac5:1234::1'), '2a09:bac5:xxxx::*');
  });

  test('Adaptive WARP Session Tracker pins max 2 regional PoP prefixes (/48 IPv6 & /24 IPv4) during match day', () => {
    const tracker = createAdaptiveWarpSessionTracker({ maxPinnedPrefixes: 2 });
    const gamedayRanges = ['2a09:bac0::/28', '104.28.0.0/16'];

    // Denied when match-day mode is inactive
    const inactive = tracker.evaluate({
      cfIp: '2a09:bac5:1111::1',
      primaryAllowedIps: ['198.51.100.10'],
      gamedayAllowedIps: gamedayRanges,
      isGamedayActive: false,
      isSecureHttps: true,
    });
    assert.equal(inactive.allowed, false);

    // Pin PoP #1 (IPv6 /48) and issue Secure HttpOnly session cookie
    const pop1 = tracker.evaluate({
      cfIp: '2a09:bac5:1111::1',
      primaryAllowedIps: ['198.51.100.10'],
      gamedayAllowedIps: gamedayRanges,
      isGamedayActive: true,
      isSecureHttps: true,
    });
    assert.equal(pop1.allowed, true);
    assert.equal(pop1.mode, 'warp-pinned');
    assert.match(pop1.setAuthCookie ?? '', /__dev_tunnel_auth=.*; HttpOnly; SameSite=Lax; Secure/);
    const authCookie = (pop1.setAuthCookie ?? '').split(';', 1)[0];

    // Pin PoP #2 (IPv4 /24)
    const pop2 = tracker.evaluate({
      cfIp: '104.28.210.44',
      primaryAllowedIps: ['198.51.100.10'],
      gamedayAllowedIps: gamedayRanges,
      isGamedayActive: true,
      isSecureHttps: true,
    });
    assert.equal(pop2.allowed, true);
    assert.equal(pop2.mode, 'warp-pinned');

    // Unauthenticated PoP #3 beyond maxPinnedPrefixes=2 is denied
    const pop3Denied = tracker.evaluate({
      cfIp: '2a09:bac2:9999::5',
      primaryAllowedIps: ['198.51.100.10'],
      gamedayAllowedIps: gamedayRanges,
      isGamedayActive: true,
      isSecureHttps: true,
    });
    assert.equal(pop3Denied.allowed, false);

    // Authenticated mobile device roaming onto PoP #3 WITH valid cookie succeeds and pins new PoP
    const pop3WithCookie = tracker.evaluate({
      cfIp: '2a09:bac2:9999::5',
      cookieHeader: authCookie,
      primaryAllowedIps: ['198.51.100.10'],
      gamedayAllowedIps: gamedayRanges,
      isGamedayActive: true,
      isSecureHttps: true,
    });
    assert.equal(pop3WithCookie.allowed, true);
    assert.equal(pop3WithCookie.mode, 'warp-cookie');
  });

  test('fails closed on unconfigured tunnel, comma-injected CF-Connecting-IP, non-loopback spoof, or host mismatch', () => {
    const prevIps = process.env.TUNNEL_ALLOWED_IPS;
    const prevHost = process.env.TUNNEL_PUBLIC_HOSTNAME;
    delete process.env.TUNNEL_ALLOWED_IPS;
    delete process.env.TUNNEL_PUBLIC_HOSTNAME;

    try {
      const mw = createTunnelSecurityMiddleware({ baseDir: repoRoot, disableLiveEdgeProbe: true });

      const unconfigured = createMockContext({
        url: '/',
        headers: { 'cf-ray': 'ray1', 'cf-connecting-ip': '203.0.113.9' },
      });
      mw(unconfigured.req, unconfigured.res, unconfigured.next);
      assert.equal(unconfigured.socketDestroyed, true);

      process.env.TUNNEL_ALLOWED_IPS = '203.0.113.9';
      process.env.TUNNEL_PUBLIC_HOSTNAME = 'preview.example.com';

      const lanSpoof = createMockContext({
        url: '/',
        remoteAddress: '192.168.86.99',
        headers: { host: 'preview.example.com', 'cf-connecting-ip': '203.0.113.9' },
      });
      mw(lanSpoof.req, lanSpoof.res, lanSpoof.next);
      assert.equal(lanSpoof.socketDestroyed, true);

      const multiIp = createMockContext({
        url: '/',
        headers: { host: 'preview.example.com', 'cf-connecting-ip': '203.0.113.9, 198.51.100.1' },
      });
      mw(multiIp.req, multiIp.res, multiIp.next);
      assert.equal(multiIp.socketDestroyed, true);

      const wrongHost = createMockContext({
        url: '/',
        headers: { host: 'other.example.com', 'cf-connecting-ip': '203.0.113.9' },
      });
      mw(wrongHost.req, wrongHost.res, wrongHost.next);
      assert.equal(wrongHost.socketDestroyed, true);
    } finally {
      if (prevIps === undefined) delete process.env.TUNNEL_ALLOWED_IPS;
      else process.env.TUNNEL_ALLOWED_IPS = prevIps;
      if (prevHost === undefined) delete process.env.TUNNEL_PUBLIC_HOSTNAME;
      else process.env.TUNNEL_PUBLIC_HOSTNAME = prevHost;
    }
  });

  test('FORCE_ON blackout policy permits Cloudflare WARP client, sets cookie, blocks sensitive paths, and serves noindex', () => {
    const prevIps = process.env.TUNNEL_ALLOWED_IPS;
    const prevHost = process.env.TUNNEL_PUBLIC_HOSTNAME;
    process.env.TUNNEL_ALLOWED_IPS = '198.51.100.42';
    delete process.env.TUNNEL_PUBLIC_HOSTNAME;

    try {
      const mw = createTunnelSecurityMiddleware({
        baseDir: repoRoot,
        disableLiveEdgeProbe: true,
        blackoutPolicy: 'FORCE_ON',
      });

      const warpReq = createMockContext({
        url: '/',
        headers: {
          host: 'preview.example.com',
          'cf-connecting-ip': '2a09:bac5:2048::abcd',
          'x-forwarded-proto': 'https',
        },
      });
      mw(warpReq.req, warpReq.res, warpReq.next);
      assert.equal(warpReq.socketDestroyed, false);
      assert.equal(warpReq.nextCalled, true);
      assert.match(warpReq.responseHeaders.get('set-cookie') ?? '', /__dev_tunnel_auth=/);
      assert.match(warpReq.responseHeaders.get('x-robots-tag') ?? '', /noindex/);

      const blockedTunnelDir = createMockContext({
        url: '/tools/tunnel/config.yml',
        headers: { host: 'localhost:3005' },
      });
      mw(blockedTunnelDir.req, blockedTunnelDir.res, blockedTunnelDir.next);
      assert.equal(blockedTunnelDir.res.statusCode, 404);
      assert.equal(blockedTunnelDir.nextCalled, false);

      const blockedApk = createMockContext({
        url: '/local-baseline/test.apk',
        headers: { host: 'localhost:3005' },
      });
      mw(blockedApk.req, blockedApk.res, blockedApk.next);
      assert.equal(blockedApk.res.statusCode, 404);

      const robots = createMockContext({
        url: '/robots.txt',
        headers: { host: 'localhost:3005' },
      });
      mw(robots.req, robots.res, robots.next);
      assert.equal(robots.res.statusCode, 200);
      assert.equal(robots.endedBody, 'User-agent: *\nDisallow: /\n');
    } finally {
      if (prevIps === undefined) delete process.env.TUNNEL_ALLOWED_IPS;
      else process.env.TUNNEL_ALLOWED_IPS = prevIps;
      if (prevHost === undefined) delete process.env.TUNNEL_PUBLIC_HOSTNAME;
      else process.env.TUNNEL_PUBLIC_HOSTNAME = prevHost;
    }
  });

  test('validateConfinedTunnelFilePath rejects UNC, traversal, and out-of-root paths', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mea-tunnel-test-'));
    try {
      const validCfg = path.join(tmpDir, 'config.yml');
      fs.writeFileSync(validCfg, 'tunnel: 00000000-0000-0000-0000-000000000000\n', 'utf-8');

      assert.equal(validateConfinedTunnelFilePath(validCfg, ['.yml'], [tmpDir]), path.resolve(validCfg));
      assert.throws(() => validateConfinedTunnelFilePath('\\\\server\\share\\config.yml', ['.yml'], [tmpDir]), /UNC/);
      assert.throws(() => validateConfinedTunnelFilePath('../outside/config.yml', ['.yml'], [tmpDir]), /traversal/);
      assert.throws(
        () => validateConfinedTunnelFilePath(path.join(os.tmpdir(), 'other.yml'), ['.yml'], [tmpDir]),
        /must reside inside/,
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('transformIndexHtml injects dev noindex without touching prod builds, and HMR transform preserves single __HMR_TIMEOUT__', () => {
    const hosts = resolveAllowedHosts(repoRoot);
    assert.ok(hosts.includes('localhost'));
    assert.ok(hosts.includes('127.0.0.1'));

    const secPlugin = createTunnelSecurityPlugin({ baseDir: repoRoot, disableLiveEdgeProbe: true });
    const hook = secPlugin.transformIndexHtml as (html: string, ctx: { server?: unknown }) => string;
    const sampleHtml = '<!DOCTYPE html><html><head><title>MEA</title></head><body></body></html>';
    assert.match(hook(sampleHtml, { server: {} }), /noindex, nofollow/);
    assert.doesNotMatch(hook(sampleHtml, {}), /noindex/);

    const hmr = createDynamicHmrPlugin(3005);
    const transformFn = hmr.transform as (code: string, id: string) => string | undefined;
    const mockClientCode = [
      'connectingPromise = maybePromise;',
      'await connectingPromise;',
      'connectingPromise = void 0;',
      'const serverHost = __SERVER_HOST__;',
      'const hmrPort = __HMR_PORT__;',
      'const socketHost = `${__HMR_HOSTNAME__ || importMetaUrl.hostname}:${hmrPort || importMetaUrl.port}${__HMR_BASE__}`;',
      'const directSocketHost = __HMR_DIRECT_TARGET__;',
      'const hmrTimeout = __HMR_TIMEOUT__;',
      'const wsToken = __WS_TOKEN__;',
      'await activeHmrClient.notifyListeners("vite:afterUpdate", payload);',
      'await waitForSuccessfulPing(url.href);',
      'location.reload();',
    ].join('\n');
    const transformed = transformFn(mockClientCode, 'C:/repo/node_modules/vite/dist/client/client.mjs') ?? '';
    assert.equal((transformed.match(/__HMR_TIMEOUT__/g) ?? []).length, 1);
    assert.match(transformed, /__meaSyncHmrState/);
  });
});
