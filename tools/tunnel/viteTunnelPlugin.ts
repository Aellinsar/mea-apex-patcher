/**
 * Cloudflare Tunnel Fail-Closed Edge Gate, Adaptive WARP Session Pinning,
 * Spanish ISP / La Liga Match-Day Probing, Zero-Crawl Protection, and Dynamic HMR Vite Plugins.
 */
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Plugin } from 'vite';
import { DEFAULT_PROBE_HOST, GAMEDAY_ALLOW_LIST } from './constants.ts';
import {
  createAdaptiveWarpSessionTracker,
  extractListsFromText,
  isIpAllowed,
  isLoopbackIp,
  maskIpForLog,
} from './ipMatcher.ts';
import {
  checkIspMatchBlock,
  detectHomeWanIps,
  normalizeBlackoutPolicy,
  type BlackoutModePolicy,
} from './ispProbe.ts';

const CONFIG_CANDIDATES = ['tools/tunnel/config.yml', 'tools/tunnel/config.local.yml'];
const CONSTANTS_CANDIDATES = [
  'tools/tunnel/constants.ts',
  'tools/tunnel/constants.local.ts',
  'tools/tunnel/constants.local.js',
];

export function resolveConfiguredTunnelHosts(baseDir: string): string[] {
  const tunnelHosts = new Set<string>();
  const envTunnelHost = (process.env.TUNNEL_PUBLIC_HOSTNAME || process.env.VITE_TUNNEL_HOST || '')
    .trim()
    .toLowerCase();
  if (envTunnelHost) tunnelHosts.add(envTunnelHost);

  for (const rel of CONFIG_CANDIDATES) {
    const cfgPath = path.resolve(baseDir, rel);
    if (!fs.existsSync(cfgPath)) continue;
    try {
      const content = fs.readFileSync(cfgPath, 'utf-8');
      for (const m of content.matchAll(/hostname:\s*([^\s#\r\n]+)/g)) {
        const clean = m[1]?.replace(/^['"]|['"]$/g, '').trim().toLowerCase();
        if (clean) tunnelHosts.add(clean);
      }
    } catch {
      // Ignore unreadable optional local tunnel config
    }
  }
  return Array.from(tunnelHosts);
}

export function resolveAllowedHosts(baseDir: string): string[] {
  const hosts = new Set<string>(['localhost', '127.0.0.1', '::1', '[::1]']);
  try {
    const localHost = os.hostname().toLowerCase().trim();
    if (localHost) {
      hosts.add(localHost);
      if (!localHost.endsWith('.local')) hosts.add(`${localHost}.local`);
    }
  } catch {
    // Ignore hostname lookup errors in restricted sandboxes
  }

  const envHosts = process.env.VITE_ALLOWED_HOSTS || process.env.EXTRA_ALLOWED_HOSTS || '';
  if (envHosts) {
    for (const h of envHosts.split(',')) {
      const t = h.trim().toLowerCase();
      if (t) hosts.add(t);
    }
  }

  for (const th of resolveConfiguredTunnelHosts(baseDir)) {
    hosts.add(th);
  }
  return Array.from(hosts);
}

export interface TunnelSecurityPluginOptions {
  /** Repository root directory (defaults to 2 levels above tools/tunnel). */
  baseDir?: string;
  /** Rewrite or inject <meta name="robots" content="noindex..."> during dev server execution (default: true). */
  rewriteDevMetaRobots?: boolean;
  /** Additional lowercase path substrings to block with 404. */
  extraBlockedSubstrings?: string[];
  /** Disable live network match-day & WAN probes (for deterministic unit tests). */
  disableLiveEdgeProbe?: boolean;
  /** Override blackout mode policy (defaults to process.env.TUNNEL_BLACKOUT_POLICY or AUTO_DETECT). */
  blackoutPolicy?: BlackoutModePolicy;
  /** Override Cloudflare Edge probe target (default: 188.114.96.5:443). */
  probeHost?: string;
}

const SENSITIVE_PATH_SUBSTRINGS = [
  '/.esedre/',
  '/tools/tunnel/',
  '/local-baseline/',
  '/.local-tools/',
  '/natives/',
  '/scratch/',
  '/.git/',
];

const SENSITIVE_EXTENSIONS = [
  '.apk',
  '.apks',
  '.aab',
  '.xapk',
  '.idsig',
  '.bundle',
  '.jks',
  '.keystore',
  '.pem',
  '.key',
  '.p12',
  '.pfx',
  '.token',
  '.yml',
  '.yaml',
  '.properties',
  '.db',
  '.sqlite',
  '.sqlite3',
];

export function createTunnelSecurityMiddleware(options?: TunnelSecurityPluginOptions) {
  const baseDir = options?.baseDir ?? path.resolve(import.meta.dirname, '../..');
  const extraBlockedSubstrings = (options?.extraBlockedSubstrings ?? []).map((s) => s.toLowerCase());
  const disableLiveEdgeProbe = options?.disableLiveEdgeProbe ?? false;
  const probeHost = options?.probeHost ?? process.env.TUNNEL_BLACKOUT_PROBE_HOST ?? DEFAULT_PROBE_HOST;

  let cachedConstantsProfiles = { defaultAllow: [] as string[], gamedayAllow: [...GAMEDAY_ALLOW_LIST] };
  let lastConstantsSignature = '';

  let lastMatchBlockCheckTime = 0;
  let isLiveMatchBlockActive = false;
  let probeInFlight: Promise<boolean> | null = null;

  let dynamicHomeWanIps: string[] = [];
  let lastWanAttemptTime = 0;
  let currentWanBackoffMs = 15_000;
  let wanProbeInFlight: Promise<string[]> | null = null;

  const warpSessionTracker = createAdaptiveWarpSessionTracker();

  async function refreshMatchBlockLive(forceImmediate: boolean): Promise<boolean> {
    if (disableLiveEdgeProbe) return isLiveMatchBlockActive;
    const now = Date.now();
    const minIntervalMs = forceImmediate ? 15_000 : 60_000;
    if (lastMatchBlockCheckTime > 0 && now - lastMatchBlockCheckTime < minIntervalMs) {
      return isLiveMatchBlockActive;
    }
    if (probeInFlight) return probeInFlight;

    lastMatchBlockCheckTime = now;
    probeInFlight = (async () => {
      try {
        const res = await checkIspMatchBlock(probeHost, 1500);
        if (res.blocked && !isLiveMatchBlockActive) {
          console.log(
            `[Tunnel Match-Day Detected] ${res.detail} -> Auto-activated GAMEDAY_ALLOW_LIST (WARP).`,
          );
        } else if (!res.blocked && isLiveMatchBlockActive) {
          console.log('[Tunnel Match-Day Cleared] Direct Cloudflare Edge reachable -> Reverted to strict WAN allowlist.');
        }
        isLiveMatchBlockActive = res.blocked;
        return isLiveMatchBlockActive;
      } finally {
        probeInFlight = null;
      }
    })();

    return probeInFlight;
  }

  async function reprobeHomeWanOnMiss(): Promise<string[]> {
    if (disableLiveEdgeProbe) return dynamicHomeWanIps;
    const now = Date.now();
    if (lastWanAttemptTime > 0 && now - lastWanAttemptTime < currentWanBackoffMs) {
      return dynamicHomeWanIps;
    }
    if (wanProbeInFlight) return wanProbeInFlight;

    lastWanAttemptTime = now;
    wanProbeInFlight = (async () => {
      try {
        const { ips } = await detectHomeWanIps(2500);
        if (ips.length > 0) {
          const changed = ips.join(',') !== dynamicHomeWanIps.join(',');
          dynamicHomeWanIps = ips;
          currentWanBackoffMs = changed ? 15_000 : Math.min(300_000, currentWanBackoffMs * 2);
          if (changed) {
            console.log(
              `[Tunnel WAN Refresh] Updated Home WAN IP(s): ${ips.map((ip) => maskIpForLog(ip)).join(', ')}`,
            );
          }
        } else {
          currentWanBackoffMs = Math.min(300_000, currentWanBackoffMs * 2);
        }
        return dynamicHomeWanIps;
      } finally {
        wanProbeInFlight = null;
      }
    })();

    return wanProbeInFlight;
  }

  function refreshConstantsProfiles(): { defaultAllow: string[]; gamedayAllow: string[] } {
    try {
      const mtimes: string[] = [];
      for (const rel of CONSTANTS_CANDIDATES) {
        const p = path.resolve(baseDir, rel);
        if (fs.existsSync(p)) {
          mtimes.push(`${rel}:${fs.statSync(p).mtimeMs}`);
        }
      }
      const sig = mtimes.join('|');
      if (sig !== lastConstantsSignature) {
        lastConstantsSignature = sig;
        const mergedDefault = new Set<string>();
        const mergedGameday = new Set<string>(GAMEDAY_ALLOW_LIST);
        for (const rel of CONSTANTS_CANDIDATES) {
          const p = path.resolve(baseDir, rel);
          if (!fs.existsSync(p)) continue;
          const parsed = extractListsFromText(fs.readFileSync(p, 'utf-8'));
          for (const ip of parsed.defaultAllow) mergedDefault.add(ip);
          for (const ip of parsed.gamedayAllow) mergedGameday.add(ip);
        }
        cachedConstantsProfiles = {
          defaultAllow: Array.from(mergedDefault),
          gamedayAllow: Array.from(mergedGameday),
        };
      }
    } catch {
      // Retain previous cached profiles on transient read errors
    }
    return cachedConstantsProfiles;
  }

  function finishMiddlewareChecks(
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
    tunnelAllowedIps: string | undefined,
    configuredTunnelHosts: string[],
  ): void {
    const rawUrlPath = (req.url || '/').split(/[?#]/, 1)[0];
    let normalizedPath = rawUrlPath;
    try {
      normalizedPath = decodeURIComponent(rawUrlPath);
    } catch {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Bad Request');
      return;
    }
    normalizedPath = normalizedPath.replace(/\\/g, '/').replace(/\/+/g, '/');
    const lowerPath = normalizedPath.toLowerCase();

    const baseName = lowerPath.slice(lowerPath.lastIndexOf('/') + 1);
    const isDotEnv = baseName === '.env' || baseName.startsWith('.env.');
    const isSensitiveSub =
      SENSITIVE_PATH_SUBSTRINGS.some((sub) => lowerPath.includes(sub)) ||
      extraBlockedSubstrings.some((sub) => lowerPath.includes(sub));
    const isSensitiveExt =
      SENSITIVE_EXTENSIONS.some((ext) => lowerPath.endsWith(ext)) || lowerPath.includes('.db-');

    if (isDotEnv || isSensitiveSub || isSensitiveExt) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Not Found');
      return;
    }

    const hostHeader = ((req.headers['x-forwarded-host'] || req.headers['host'] || '') as string);
    const hostname = hostHeader.split(',')[0].split(':')[0].toLowerCase().trim();
    const isDevOrTunnelHost =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname === '[::1]' ||
      hostname.endsWith('.local') ||
      configuredTunnelHosts.includes(hostname) ||
      Boolean(tunnelAllowedIps);

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');

    if (isDevOrTunnelHost) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet, noimageindex');

      if (rawUrlPath === '/robots.txt') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.end('User-agent: *\nDisallow: /\n');
        return;
      }

      if (
        rawUrlPath === '/sitemap.xml' ||
        rawUrlPath.startsWith('/sitemap') ||
        rawUrlPath === '/llms.txt' ||
        rawUrlPath === '/llms-full.txt'
      ) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.end('Not Found');
        return;
      }
    }

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    next();
  }

  return function tunnelSecurityMiddleware(
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ): void {
    const tunnelAllowedIps = process.env.TUNNEL_ALLOWED_IPS;
    const cfIpRaw = ((req.headers['cf-connecting-ip'] || '') as string).trim();
    const isCfTunnelRequest = Boolean(
      cfIpRaw ||
        req.headers['cf-ray'] ||
        req.headers['cf-visitor'] ||
        req.headers['cf-ipcountry'],
    );
    const configuredTunnelHosts = resolveConfiguredTunnelHosts(baseDir);

    if (!isCfTunnelRequest) {
      finishMiddlewareChecks(req, res, next, tunnelAllowedIps, configuredTunnelHosts);
      return;
    }

    // 1. Physical socket peer check: CF-* headers may ONLY arrive from local loopback cloudflared
    const remoteSocketAddr = req.socket?.remoteAddress;
    if (remoteSocketAddr && !isLoopbackIp(remoteSocketAddr)) {
      console.warn(
        `[Tunnel Spoof Blocked] Non-loopback peer ${maskIpForLog(remoteSocketAddr)} sent CF-* headers -> Socket Terminated`,
      );
      req.socket?.destroy();
      return;
    }

    // 2. Fail-closed gate when tunnel is not explicitly armed or CF-Connecting-IP is missing/multi-valued
    if (!tunnelAllowedIps || !cfIpRaw || cfIpRaw.includes(',')) {
      console.warn(
        `[Tunnel Fail-Closed] Unconfigured tunnel or malformed CF-Connecting-IP | Path: ${req.url} -> Socket Terminated`,
      );
      req.socket?.destroy();
      return;
    }

    // 3. Pinned public tunnel hostname check (when configured)
    const pinnedHost = (process.env.TUNNEL_PUBLIC_HOSTNAME || '').trim().toLowerCase();
    if (pinnedHost) {
      const incomingHostHeader = ((req.headers['x-forwarded-host'] || req.headers['host'] || '') as string);
      const incomingHost = incomingHostHeader.split(',')[0].split(':')[0].trim().toLowerCase();
      if (incomingHost && incomingHost !== pinnedHost) {
        console.warn(
          `[Tunnel Host Mismatch] Expected "${pinnedHost}", got "${incomingHost}" -> Socket Terminated`,
        );
        req.socket?.destroy();
        return;
      }
    }

    if (tunnelAllowedIps === '*') {
      if (req.url === '/' || (!req.url?.startsWith('/@') && !req.url?.includes('.'))) {
        console.log(`[Tunnel Ingress - Public] Allowed IP: ${maskIpForLog(cfIpRaw)} (Path: ${req.url})`);
      }
      finishMiddlewareChecks(req, res, next, tunnelAllowedIps, configuredTunnelHosts);
      return;
    }

    const profiles = refreshConstantsProfiles();
    const policy = normalizeBlackoutPolicy(
      options?.blackoutPolicy ?? process.env.TUNNEL_BLACKOUT_POLICY,
    );
    const baseAllowedList = tunnelAllowedIps
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const gamedayList = profiles.gamedayAllow.length > 0 ? profiles.gamedayAllow : [...GAMEDAY_ALLOW_LIST];

    const computeEvaluation = () => {
      const primaryList = Array.from(
        new Set([
          ...baseAllowedList.filter((ip) => !gamedayList.includes(ip)),
          ...profiles.defaultAllow,
          ...dynamicHomeWanIps,
        ]),
      );
      const isGamedayActive =
        policy === 'FORCE_ON' ||
        (policy === 'AUTO_DETECT' && isLiveMatchBlockActive) ||
        baseAllowedList.some((ip) => gamedayList.includes(ip));

      const xfp = ((req.headers['x-forwarded-proto'] || '') as string).toLowerCase();
      const cfVisitor = ((req.headers['cf-visitor'] || '') as string).toLowerCase();
      const isSecureHttps = xfp === 'https' || cfVisitor.includes('"https"');

      return warpSessionTracker.evaluate({
        cfIp: cfIpRaw,
        cookieHeader: req.headers['cookie'],
        primaryAllowedIps: primaryList,
        gamedayAllowedIps: gamedayList,
        isGamedayActive,
        isSecureHttps,
      });
    };

    if (!disableLiveEdgeProbe && policy === 'AUTO_DETECT') {
      void refreshMatchBlockLive(false);
    }

    const initialEval = computeEvaluation();
    if (initialEval.allowed) {
      if (initialEval.setAuthCookie) {
        res.setHeader('Set-Cookie', initialEval.setAuthCookie);
      }
      if (req.url === '/' || (!req.url?.startsWith('/@') && !req.url?.includes('.'))) {
        console.log(
          `[Tunnel Ingress - ${initialEval.mode}] Allowed IP: ${maskIpForLog(cfIpRaw)} (Path: ${req.url})`,
        );
      }
      finishMiddlewareChecks(req, res, next, tunnelAllowedIps, configuredTunnelHosts);
      return;
    }

    if (disableLiveEdgeProbe) {
      console.warn(
        `[Tunnel Hard-Drop] Unauthorized IP: ${maskIpForLog(cfIpRaw)} | Method: ${req.method} | Path: ${req.url} -> Socket Terminated`,
      );
      req.socket?.destroy();
      return;
    }

    // Instant first-tap re-probe on allowlist miss (handles dynamic router WAN IP roll or freshly started La Liga block)
    void (async () => {
      const isWarpCandidate = policy === 'AUTO_DETECT' && isIpAllowed(cfIpRaw, gamedayList);
      await Promise.all([
        reprobeHomeWanOnMiss(),
        isWarpCandidate ? refreshMatchBlockLive(true) : Promise.resolve(false),
      ]);

      const retryEval = computeEvaluation();
      if (!retryEval.allowed) {
        console.warn(
          `[Tunnel Hard-Drop] Unauthorized IP: ${maskIpForLog(cfIpRaw)} | Method: ${req.method} | Path: ${req.url} -> Socket Terminated`,
        );
        req.socket?.destroy();
        return;
      }

      if (retryEval.setAuthCookie) {
        res.setHeader('Set-Cookie', retryEval.setAuthCookie);
      }
      if (req.url === '/' || (!req.url?.startsWith('/@') && !req.url?.includes('.'))) {
        console.log(
          `[Tunnel Ingress - ${retryEval.mode}] Allowed IP: ${maskIpForLog(cfIpRaw)} (Path: ${req.url})`,
        );
      }
      finishMiddlewareChecks(req, res, next, tunnelAllowedIps, configuredTunnelHosts);
    })();
  };
}

export function createTunnelSecurityPlugin(options?: TunnelSecurityPluginOptions): Plugin {
  const rewriteDevMetaRobots = options?.rewriteDevMetaRobots ?? true;
  const middleware = createTunnelSecurityMiddleware(options);

  return {
    name: 'tunnel-security-plugin',
    transformIndexHtml(html, ctx) {
      if (!ctx.server || !rewriteDevMetaRobots) return html;
      const noindexTag =
        '<meta name="robots" content="noindex, nofollow, noarchive, nosnippet, noimageindex" />';
      if (html.includes('<meta name="robots"')) {
        return html.replace(/<meta\s+name="robots"[^>]*>/i, noindexTag);
      }
      return html.replace('<head>', `<head>\n    ${noindexTag}`);
    },
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export function createDynamicHmrPlugin(devServerPort: number): Plugin {
  const serverBootId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let hmrUpdateSeq = 0;

  const isUpdatePayload = (first: unknown): boolean => {
    const obj = first as { type?: string } | string | undefined;
    const msgType = typeof obj === 'string' ? obj : obj?.type;
    return (
      msgType === 'update' ||
      msgType === 'full-reload' ||
      msgType === 'prune' ||
      msgType === 'bundled-dev-update'
    );
  };

  return {
    name: 'dynamic-hmr-client',
    configureServer(server) {
      if (server?.ws && typeof server.ws.send === 'function') {
        const origSend = server.ws.send.bind(server.ws);
        server.ws.send = ((...args: unknown[]) => {
          if (isUpdatePayload(args[0])) hmrUpdateSeq += 1;
          return (origSend as (...a: unknown[]) => unknown)(...args);
        }) as typeof server.ws.send;
      }

      const envs = (
        server as unknown as {
          environments?: Record<string, { hot?: { send?: (...a: unknown[]) => unknown } }>;
        }
      )?.environments;
      const clientHot = envs?.client?.hot;
      if (clientHot && typeof clientHot.send === 'function') {
        const origHotSend = clientHot.send.bind(clientHot);
        clientHot.send = (...args: unknown[]) => {
          if (isUpdatePayload(args[0])) hmrUpdateSeq += 1;
          return origHotSend(...args);
        };
      }

      server?.middlewares?.use('/__dev_hmr_state', (_req, res) => {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.end(JSON.stringify({ bootId: serverBootId, seq: hmrUpdateSeq }));
      });
    },
    transform(code, id) {
      const normalizedId = id.replace(/\\/g, '/');
      if (
        normalizedId.includes('vite/dist/client/client.mjs') ||
        normalizedId.includes('vite/dist/client/bundledDevClient.mjs')
      ) {
        return code
          .replace(
            'const hmrPort = __HMR_PORT__;',
            `const hmrPort = __HMR_PORT__ || (importMetaUrl.protocol === "https:" ? 443 : (importMetaUrl.port || ${devServerPort}));`,
          )
          .replace(
            'const socketHost = `${__HMR_HOSTNAME__ || importMetaUrl.hostname}:${hmrPort || importMetaUrl.port}${__HMR_BASE__}`;',
            `const socketHost = \`\${__HMR_HOSTNAME__ || importMetaUrl.hostname}\${importMetaUrl.port ? \`:\${importMetaUrl.port}\` : (importMetaUrl.protocol === "https:" ? "" : ":${devServerPort}")}\${__HMR_BASE__}\`;`,
          )
          .replace('const directSocketHost = __HMR_DIRECT_TARGET__;', 'const directSocketHost = socketHost;')
          .replace('const serverHost = __SERVER_HOST__;', 'const serverHost = importMetaUrl.host;')
          .replace(
            /connectingPromise = maybePromise;\s*await connectingPromise;\s*connectingPromise = void 0;/,
            'connectingPromise = maybePromise; try { await connectingPromise; } finally { connectingPromise = void 0; }',
          )
          // Keep __HMR_TIMEOUT__ only once so Vite's non-global .replace('__HMR_TIMEOUT__', ...) leaves zero undeclared tokens
          .replace(
            'const hmrTimeout = __HMR_TIMEOUT__;',
            'const __rawHmrTimeout = __HMR_TIMEOUT__; const hmrTimeout = importMetaUrl.protocol === "https:" ? Math.min(__rawHmrTimeout || 15000, 15000) : __rawHmrTimeout;',
          )
          .replace(
            'const wsToken = __WS_TOKEN__;',
            `const wsToken = __WS_TOKEN__;
let __meaBootId = null;
let __meaHmrSeq = null;
async function __meaSyncHmrState() {
  try {
    const r = await fetch(\`\${base}__dev_hmr_state\`, { cache: "no-store" });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}
if (typeof window !== "undefined") {
  __meaSyncHmrState().then((s) => {
    if (s) {
      __meaBootId = s.bootId;
      __meaHmrSeq = s.seq;
    }
  });
}`,
          )
          .replace(
            /notifyListeners\("vite:afterUpdate",\s*payload\);/,
            '$& __meaSyncHmrState().then((s) => { if (s) { __meaBootId = s.bootId; __meaHmrSeq = s.seq; } });',
          )
          .replace(
            /await waitForSuccessfulPing\(url\.href\);\s*location\.reload\(\);/,
            `await waitForSuccessfulPing(url.href);
const __nextHmrState = await __meaSyncHmrState();
if (__nextHmrState && __meaBootId !== null && (__nextHmrState.bootId !== __meaBootId || __nextHmrState.seq !== __meaHmrSeq)) {
  location.reload();
} else {
  if (__nextHmrState) {
    __meaBootId = __nextHmrState.bootId;
    __meaHmrSeq = __nextHmrState.seq;
  }
  while (true) {
    try { await transport.disconnect(); } catch {}
    try {
      await transport.connect(createHMRHandler(handleMessage));
      console.debug("[vite] tunnel websocket silently reconnected without page reload.");
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 1500));
      await waitForSuccessfulPing(url.href);
    }
  }
}`,
          );
      }
      return undefined;
    },
  };
}
