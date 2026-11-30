/**
 * Development Cloudflare Tunnel Whitelist & ISP Blackout Constants
 *
 * Defines the two dynamic edge allowlist profiles:
 * 1. DEFAULT_ALLOW_LIST: Active during normal conditions alongside auto-detected Home WAN IPs.
 * 2. GAMEDAY_ALLOW_LIST: Active when regional ISP Cloudflare Edge blocks (such as Spanish ISP
 *    La Liga match-day blocks) are detected or forced via --gameday, gated by Adaptive WARP
 *    Session & Regional PoP (/48 IPv6 and /24 IPv4) Pinning.
 *
 * Place any personal static IPs in gitignored `tools/tunnel/constants.local.ts` (hot-reloaded
 * automatically by Vite on incoming requests without restarting the dev server).
 */

export const DEFAULT_PROBE_HOST = '188.114.96.5:443';

export const DEFAULT_ALLOW_LIST: string[] = [
  // Leave empty in tracked source; place personal static IPs in gitignored constants.local.ts
];

export const GAMEDAY_ALLOW_LIST: string[] = [
  '2a09:bac0::/28', // Cloudflare 1.1.1.1 WARP IPv6 egress range
  '104.28.0.0/16', // Cloudflare 1.1.1.1 WARP IPv4 egress range
];
