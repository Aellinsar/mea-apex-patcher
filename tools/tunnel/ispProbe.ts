/**
 * Spanish ISP / La Liga Cloudflare Edge Blackout Probe & Home WAN IP Detector.
 *
 * Combines the PKIX Cloudflare certificate identity check + 2-of-2 confirmation from
 * OortLAN/ESTA `IspBlackoutProbeService` and WARP-egress filtering from `ExternalWanIpDetector`.
 */
import net from 'node:net';
import tls from 'node:tls';
import { DEFAULT_PROBE_HOST, GAMEDAY_ALLOW_LIST } from './constants.ts';
import { isIpInCidr, isLoopbackIp, stripIpv6ZoneAndMappedPrefix } from './ipMatcher.ts';

export type BlackoutModePolicy = 'OFF' | 'AUTO_DETECT' | 'FORCE_ON';

export function normalizeBlackoutPolicy(raw?: string | null): BlackoutModePolicy {
  const upper = (raw ?? 'AUTO_DETECT').trim().toUpperCase();
  if (upper === 'OFF' || upper === 'STRICT') return 'OFF';
  if (upper === 'FORCE_ON' || upper === 'GAMEDAY' || upper === 'ON') return 'FORCE_ON';
  return 'AUTO_DETECT';
}

export interface EdgeProbeResult {
  blocked: boolean;
  isTimeout: boolean;
  detail: string;
}

function isTrustedCloudflareEdgeIdentity(rawName: string | undefined): boolean {
  if (!rawName) return false;
  let lower = rawName.trim().toLowerCase();
  if (lower.startsWith('*.')) lower = lower.slice(2);
  return (
    lower === 'cloudflare.com' ||
    lower.endsWith('.cloudflare.com') ||
    lower === 'cloudflare-dns.com' ||
    lower.endsWith('.cloudflare-dns.com') ||
    lower === 'one.one.one.one'
  );
}

function verifyCloudflareEdgeCertForIp(cert: tls.PeerCertificate, targetIp: string): Error | undefined {
  const alt = cert.subjectaltname ?? '';
  for (const rawEntry of alt.split(',')) {
    const entry = rawEntry.trim();
    if (entry.startsWith('IP Address:')) {
      const ipVal = entry.slice('IP Address:'.length).trim();
      if (ipVal.toLowerCase() === targetIp.toLowerCase()) return undefined;
    } else if (entry.startsWith('DNS:')) {
      const dnsVal = entry.slice('DNS:'.length).trim();
      if (isTrustedCloudflareEdgeIdentity(dnsVal)) return undefined;
    }
  }
  const cn = typeof cert.subject?.CN === 'string' ? cert.subject.CN : Array.isArray(cert.subject?.CN) ? cert.subject.CN[0] : undefined;
  if (isTrustedCloudflareEdgeIdentity(cn)) return undefined;
  return new Error('Peer certificate identity does not match Cloudflare Edge');
}

export function parseProbeHostPort(rawSpec?: string): { host: string; port: number } {
  const cleaned = (rawSpec?.trim() || DEFAULT_PROBE_HOST).replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (cleaned.startsWith('[')) {
    const end = cleaned.indexOf(']');
    if (end > 1) {
      const host = cleaned.slice(1, end);
      const rest = cleaned.slice(end + 1);
      const port = rest.startsWith(':') ? parseInt(rest.slice(1), 10) : 443;
      return { host, port: port === 8443 ? 8443 : 443 };
    }
  }
  const colon = cleaned.indexOf(':');
  if (colon > 0 && colon === cleaned.lastIndexOf(':')) {
    const host = cleaned.slice(0, colon).trim();
    const port = parseInt(cleaned.slice(colon + 1), 10);
    return { host, port: port === 8443 ? 8443 : 443 };
  }
  return { host: cleaned, port: 443 };
}

export function probeCloudflareEdgeOnce(
  targetSpec: string = DEFAULT_PROBE_HOST,
  timeoutMs = 1500,
): Promise<EdgeProbeResult> {
  const { host, port } = parseProbeHostPort(targetSpec);
  if (!host || isLoopbackIp(host)) {
    return Promise.resolve({ blocked: false, isTimeout: false, detail: 'Probe skipped (disallowed loopback host)' });
  }

  const isIpLiteral = net.isIP(host) !== 0;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: EdgeProbeResult) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(res);
    };

    const socket = tls.connect({
      host,
      port,
      rejectUnauthorized: true,
      servername: isIpLiteral ? undefined : host,
      checkServerIdentity: isIpLiteral
        ? (_servername, cert) => verifyCloudflareEdgeCertForIp(cert, host)
        : tls.checkServerIdentity,
    });

    socket.setTimeout(timeoutMs, () => {
      finish({
        blocked: true,
        isTimeout: true,
        detail: `Edge TLS probe timed out (${timeoutMs}ms) on ${host}:${port}`,
      });
    });

    socket.once('secureConnect', () => {
      finish({
        blocked: false,
        isTimeout: false,
        detail: `Direct Cloudflare Edge TLS reachable (${host}:${port})`,
      });
    });

    socket.once('error', (err: Error & { code?: string }) => {
      const code = err.code ?? '';
      const msg = err.message ?? '';
      const isTlsInterception =
        msg.includes('self-signed') ||
        msg.includes('does not match Cloudflare Edge') ||
        code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
        code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
        code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
        code === 'CERT_HAS_EXPIRED' ||
        code === 'ERR_TLS_CERT_ALTNAME_INVALID';
      const isTcpResetOrDrop =
        code === 'ECONNRESET' ||
        code === 'ECONNREFUSED' ||
        code === 'EHOSTUNREACH' ||
        code === 'ENETUNREACH' ||
        code === 'EPIPE';
      const isDnsSinkhole = code === 'ENOTFOUND' || code === 'EAI_AGAIN';

      if (isTlsInterception || isTcpResetOrDrop || isDnsSinkhole) {
        finish({
          blocked: true,
          isTimeout: false,
          detail: `ISP edge interception/reset (${code || msg}) on ${host}:${port}`,
        });
      } else {
        finish({
          blocked: false,
          isTimeout: false,
          detail: `Probe non-blocking error (${code || msg})`,
        });
      }
    });
  });
}

/**
 * Probes Cloudflare Edge with 2-of-2 confirmation on block/timeout (150ms retry backoff)
 * to eliminate false positives from transient Wi-Fi jitter.
 */
export async function checkIspMatchBlock(
  targetSpec: string = DEFAULT_PROBE_HOST,
  timeoutMs = 1500,
): Promise<EdgeProbeResult> {
  const first = await probeCloudflareEdgeOnce(targetSpec, timeoutMs);
  if (!first.blocked) return first;

  await new Promise((r) => setTimeout(r, 150));
  const second = await probeCloudflareEdgeOnce(targetSpec, timeoutMs);
  if (!second.blocked) return second;

  return {
    blocked: true,
    isTimeout: second.isTimeout,
    detail: `${second.detail} (confirmed 2/2)`,
  };
}

export interface DetectedWanIpsResult {
  ips: string[];
  hostWarpActive: boolean;
}

function isSharedWarpEgressIp(ip: string): boolean {
  return GAMEDAY_ALLOW_LIST.some((cidr) => isIpInCidr(ip, cidr));
}

function parsePublicCandidateIp(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const clean = stripIpv6ZoneAndMappedPrefix(raw);
  if (!clean || isLoopbackIp(clean)) return null;
  if (net.isIP(clean) === 0) return null;
  if (
    clean.startsWith('10.') ||
    clean.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(clean) ||
    clean.startsWith('169.254.') ||
    clean.toLowerCase().startsWith('fe80:') ||
    clean.toLowerCase().startsWith('fc') ||
    clean.toLowerCase().startsWith('fd')
  ) {
    return null;
  }
  return clean;
}

async function fetchTextBounded(url: string, timeoutMs = 3000): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const text = await res.text();
    return text.length <= 4096 ? text : null;
  } catch {
    return null;
  }
}

export async function detectHomeWanIps(timeoutMs = 3000): Promise<DetectedWanIpsResult> {
  const [cfV4Body, cfV6Body, ipifyV4Body, ipify64Body] = await Promise.all([
    fetchTextBounded('https://1.1.1.1/cdn-cgi/trace', timeoutMs),
    fetchTextBounded('https://[2606:4700:4700::1111]/cdn-cgi/trace', timeoutMs),
    fetchTextBounded('https://api.ipify.org?format=json', timeoutMs),
    fetchTextBounded('https://api64.ipify.org?format=json', timeoutMs),
  ]);

  const warpRegex = /^warp=(on|plus)$/im;
  const hostWarpActive =
    Boolean(cfV4Body && warpRegex.test(cfV4Body)) ||
    Boolean(cfV6Body && warpRegex.test(cfV6Body));

  if (hostWarpActive) {
    return { ips: [], hostWarpActive: true };
  }

  const ips = new Set<string>();
  const extractTraceIp = (body: string | null): string | null => {
    if (!body) return null;
    const m = body.match(/^ip=([^\r\n]+)$/m);
    return parsePublicCandidateIp(m?.[1]);
  };
  const extractJsonIp = (body: string | null): string | null => {
    if (!body) return null;
    const m = body.match(/"ip"\s*:\s*"([^"]+)"/);
    return parsePublicCandidateIp(m?.[1]);
  };

  for (const candidate of [
    extractTraceIp(cfV4Body),
    extractTraceIp(cfV6Body),
    extractJsonIp(ipifyV4Body),
    extractJsonIp(ipify64Body),
  ]) {
    if (candidate && !isSharedWarpEgressIp(candidate)) {
      ips.add(candidate);
    }
  }

  return { ips: Array.from(ips), hostWarpActive: false };
}
