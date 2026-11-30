/**
 * IP Matching, CIDR Subnet Validation, Log Masking, and Adaptive WARP Session Pinning
 * for Cloudflare Tunnel dev previews (including regional ISP / La Liga match-day blocks).
 */
import crypto from 'node:crypto';

export function stripIpv6ZoneAndMappedPrefix(rawIp: string): string {
  let clean = rawIp.trim();
  const zoneIdx = clean.indexOf('%');
  if (zoneIdx > 0) clean = clean.slice(0, zoneIdx);
  if (clean.toLowerCase().startsWith('::ffff:')) {
    const tail = clean.slice(7);
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(tail)) {
      return tail;
    }
  }
  return clean;
}

export function isLoopbackIp(ip: string | undefined | null): boolean {
  if (!ip) return false;
  const clean = stripIpv6ZoneAndMappedPrefix(ip).toLowerCase();
  return clean === '127.0.0.1' || clean === '::1' || clean === 'localhost';
}

export function normalizeIpv6(ip: string): string | null {
  const cleanIp = stripIpv6ZoneAndMappedPrefix(ip).toLowerCase();
  if (!cleanIp.includes(':')) return null;

  if (cleanIp.includes(':::') || (cleanIp.match(/::/g) || []).length > 1) {
    return null;
  }

  const halves = cleanIp.split('::');
  let leftParts = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const rightParts = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];

  if (halves.length === 2) {
    const missing = 8 - (leftParts.length + rightParts.length);
    if (missing < 0) return null;
    const middle = Array<string>(missing).fill('0');
    leftParts = [...leftParts, ...middle, ...rightParts];
  }

  if (leftParts.length !== 8) return null;

  const hexRegex = /^[0-9a-f]{1,4}$/i;
  for (const part of leftParts) {
    if (!hexRegex.test(part)) return null;
  }

  return leftParts.map((p) => p.padStart(4, '0')).join(':');
}

export function getIpv6Prefix64(ip: string): string | null {
  const norm = normalizeIpv6(ip);
  if (!norm) return null;
  return norm.split(':').slice(0, 4).join(':');
}

export function getIpv6Prefix48(ip: string): string | null {
  const norm = normalizeIpv6(ip);
  if (!norm) return null;
  return norm.split(':').slice(0, 3).join(':');
}

export function getIpv4Prefix24(ip: string): string | null {
  const clean = stripIpv6ZoneAndMappedPrefix(ip);
  const parts = clean.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return null;
  return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
}

export function ipv6ToBigInt(ip: string): bigint | null {
  const norm = normalizeIpv6(ip);
  if (!norm) return null;
  const parts = norm.split(':');
  let result = 0n;
  for (const part of parts) {
    result = (result << 16n) | BigInt(parseInt(part, 16));
  }
  return result;
}

export function ipv4ToBigInt(ip: string): bigint | null {
  const clean = stripIpv6ZoneAndMappedPrefix(ip);
  const parts = clean.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return null;
  let result = 0n;
  for (const part of parts) {
    result = (result << 8n) | BigInt(part);
  }
  return result;
}

export function isIpInCidr(ip: string, cidr: string): boolean {
  if (!cidr.includes('/')) return false;
  const cleanIp = stripIpv6ZoneAndMappedPrefix(ip);
  const [netStr, prefixStr] = cidr.split('/');
  const prefixLen = parseInt(prefixStr, 10);
  if (Number.isNaN(prefixLen)) return false;

  if (cleanIp.includes(':') && netStr.includes(':')) {
    if (prefixLen < 0 || prefixLen > 128) return false;
    const ipInt = ipv6ToBigInt(cleanIp);
    const netInt = ipv6ToBigInt(netStr);
    if (ipInt === null || netInt === null) return false;
    if (prefixLen === 0) return true;
    const shift = 128n - BigInt(prefixLen);
    return ipInt >> shift === netInt >> shift;
  }

  if (!cleanIp.includes(':') && !netStr.includes(':')) {
    if (prefixLen < 0 || prefixLen > 32) return false;
    const ipInt = ipv4ToBigInt(cleanIp);
    const netInt = ipv4ToBigInt(netStr);
    if (ipInt === null || netInt === null) return false;
    if (prefixLen === 0) return true;
    const shift = 32n - BigInt(prefixLen);
    return ipInt >> shift === netInt >> shift;
  }

  return false;
}

export function maskIpForLog(rawIp: string | undefined | null): string {
  if (!rawIp) return 'unknown';
  const clean = stripIpv6ZoneAndMappedPrefix(rawIp);
  if (clean.includes('/')) {
    const [addr, prefix] = clean.split('/', 2);
    return `${maskIpForLog(addr)}/${prefix}`;
  }
  const v6 = normalizeIpv6(clean);
  if (v6) {
    const parts = v6.split(':');
    return `${parts[0]}:${parts[1]}:xxxx::*`;
  }
  const v4 = clean.split('.');
  if (v4.length === 4) {
    return `${v4[0]}.${v4[1]}.x.x`;
  }
  return 'masked';
}

export function extractIpsFromText(content: string): string[] {
  const ips = new Set<string>();
  const matches = content.matchAll(/['"]\s*([0-9a-fA-F:./]+)\s*['"]/g);
  for (const m of matches) {
    const candidate = m[1].trim();
    if (candidate.includes('.') || candidate.includes(':')) {
      ips.add(candidate);
    }
  }
  return Array.from(ips);
}

export function extractListsFromText(content: string): {
  defaultAllow: string[];
  gamedayAllow: string[];
} {
  const defaultAllow: string[] = [];
  const gamedayAllow: string[] = [];

  const defaultMatch = content.match(/export\s+const\s+DEFAULT_ALLOW_LIST(?:\s*:[^=]+)?\s*=\s*\[([\s\S]*?)\];/);
  if (defaultMatch?.[1]) {
    defaultAllow.push(...extractIpsFromText(defaultMatch[1]));
  }

  const gamedayMatch = content.match(/export\s+const\s+GAMEDAY_ALLOW_LIST(?:\s*:[^=]+)?\s*=\s*\[([\s\S]*?)\];/);
  if (gamedayMatch?.[1]) {
    gamedayAllow.push(...extractIpsFromText(gamedayMatch[1]));
  }

  return { defaultAllow, gamedayAllow };
}

export function isIpAllowed(clientIp: string | undefined | null, allowedIps: string[]): boolean {
  if (!clientIp) return false;
  const cleanClient = stripIpv6ZoneAndMappedPrefix(clientIp);
  if (!cleanClient) return false;

  if (isLoopbackIp(cleanClient)) {
    return true;
  }

  for (const allowed of allowedIps) {
    const cleanAllowed = allowed.trim();
    if (!cleanAllowed) continue;
    if (cleanAllowed === '*') return true;

    if (cleanAllowed.includes('/')) {
      if (isIpInCidr(cleanClient, cleanAllowed)) {
        return true;
      }
      continue;
    }

    const normAllowed = stripIpv6ZoneAndMappedPrefix(cleanAllowed);
    if (cleanClient.toLowerCase() === normAllowed.toLowerCase()) {
      return true;
    }

    const clientV6Norm = normalizeIpv6(cleanClient);
    const allowedV6Norm = normalizeIpv6(normAllowed);
    if (clientV6Norm && allowedV6Norm) {
      if (clientV6Norm === allowedV6Norm) return true;
      const clientPrefix = getIpv6Prefix64(cleanClient);
      const allowedPrefix = getIpv6Prefix64(normAllowed);
      if (clientPrefix && allowedPrefix && clientPrefix === allowedPrefix) {
        return true;
      }
    }
  }

  return false;
}

export interface AdaptiveWarpEvaluation {
  allowed: boolean;
  mode: 'primary' | 'warp-cookie' | 'warp-pinned' | 'denied';
  setAuthCookie?: string;
  pinnedPrefix?: string;
}

/**
 * Adaptive session + regional PoP (/48 IPv6 or /24 IPv4) tracker for Cloudflare WARP fallback
 * during Spanish ISP / La Liga match-day blocks:
 * - Primary WAN clients receive an HttpOnly `__dev_tunnel_auth` session cookie so switching to WARP
 *   mid-session survives PoP prefix handoffs.
 * - During active match-day blocks, instead of leaving all subnets in 2a09:bac0::/28 and 104.28.0.0/16
 *   wide open, pins at most `maxPinnedPrefixes` active regional PoP prefixes with a rolling 30m TTL
 *   and issues the session cookie to authorized devices.
 */
export function createAdaptiveWarpSessionTracker(options?: {
  maxPinnedPrefixes?: number;
  ttlMs?: number;
  cookieName?: string;
}) {
  const maxPinnedPrefixes = options?.maxPinnedPrefixes ?? 2;
  const ttlMs = options?.ttlMs ?? 30 * 60 * 1000;
  const cookieName = options?.cookieName ?? '__dev_tunnel_auth';
  const sessionToken = crypto.randomBytes(24).toString('hex');
  const pinnedPrefixes = new Map<string, number>();

  function buildSetCookieHeader(isSecureHttps: boolean): string {
    const secureAttr = isSecureHttps ? '; Secure' : '';
    return `${cookieName}=${sessionToken}; Path=/; HttpOnly; SameSite=Lax${secureAttr}; Max-Age=43200`;
  }

  function hasValidCookie(cookieHeader?: string | string[]): boolean {
    if (!cookieHeader) return false;
    const raw = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader;
    const parts = raw.split(';');
    for (const part of parts) {
      const eq = part.indexOf('=');
      if (eq <= 0) continue;
      const k = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim();
      if (k === cookieName && v.length === sessionToken.length) {
        const a = Buffer.from(v, 'utf8');
        const b = Buffer.from(sessionToken, 'utf8');
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          return true;
        }
      }
    }
    return false;
  }

  function pruneExpired(now: number): void {
    for (const [prefix, expiresAt] of pinnedPrefixes.entries()) {
      if (now >= expiresAt) {
        pinnedPrefixes.delete(prefix);
      }
    }
  }

  function resolveRegionalPopPrefix(cfIp: string): string {
    return (
      getIpv6Prefix48(cfIp) ||
      getIpv6Prefix64(cfIp) ||
      getIpv4Prefix24(cfIp) ||
      stripIpv6ZoneAndMappedPrefix(cfIp).toLowerCase()
    );
  }

  return {
    evaluate(params: {
      cfIp: string;
      cookieHeader?: string | string[];
      primaryAllowedIps: string[];
      gamedayAllowedIps: string[];
      isGamedayActive: boolean;
      isSecureHttps?: boolean;
    }): AdaptiveWarpEvaluation {
      const {
        cfIp,
        cookieHeader,
        primaryAllowedIps,
        gamedayAllowedIps,
        isGamedayActive,
        isSecureHttps = false,
      } = params;
      const now = Date.now();
      pruneExpired(now);

      const cookieValid = hasValidCookie(cookieHeader);

      if (isIpAllowed(cfIp, primaryAllowedIps)) {
        return {
          allowed: true,
          mode: 'primary',
          setAuthCookie: cookieValid ? undefined : buildSetCookieHeader(isSecureHttps),
        };
      }

      if (isGamedayActive && isIpAllowed(cfIp, gamedayAllowedIps)) {
        const prefix = resolveRegionalPopPrefix(cfIp);

        if (cookieValid) {
          pinnedPrefixes.set(prefix, now + ttlMs);
          return {
            allowed: true,
            mode: 'warp-cookie',
            pinnedPrefix: prefix,
          };
        }

        if (pinnedPrefixes.has(prefix) || pinnedPrefixes.size < maxPinnedPrefixes) {
          pinnedPrefixes.set(prefix, now + ttlMs);
          return {
            allowed: true,
            mode: 'warp-pinned',
            setAuthCookie: buildSetCookieHeader(isSecureHttps),
            pinnedPrefix: prefix,
          };
        }
      }

      return { allowed: false, mode: 'denied' };
    },
  };
}
