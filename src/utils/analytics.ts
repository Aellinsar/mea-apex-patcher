/**
 * Cloudflare Web Analytics edge mounting utility.
 * Injects a cookieless, GDPR-compliant performance and traffic beacon.
 */

export interface CloudflareBeaconOptions {
  /**
   * Whether Single Page Application navigation transitions should be tracked.
   * Defaults to true.
   */
  spa?: boolean;

  /**
   * Environment override controlling whether the beacon is injected.
   * Defaults to import.meta.env?.PROD (production-only).
   */
  isProd?: boolean;
}

/**
 * Dynamically mounts the Cloudflare Web Analytics beacon script in production environments.
 * Ensures zero beacon traffic is sent from local dev servers (localhost), dev tunnels,
 * preview servers, or test runners.
 *
 * @param token The 32-character hexadecimal site token from Cloudflare Web Analytics.
 * @param options Configuration options for SPA tracking and environment overrides.
 */
export function mountCloudflareBeacon(token: string, options: CloudflareBeaconOptions = {}): void {
  const viteEnv = (import.meta as ImportMeta & { env?: { PROD?: boolean } }).env;
  const { spa = true, isProd = Boolean(viteEnv?.PROD) } = options;

  // Only inject the beacon in production builds and when running in a real browser environment
  if (!isProd || typeof document === 'undefined') {
    return;
  }

  // Prevent local development or staging preview leaks even if running a production build preview
  if (typeof window !== 'undefined' && window.location) {
    const hostname = window.location.hostname;
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.aroomwithamoose.com')
    ) {
      return;
    }
  }

  // Prevent duplicate script tags if re-invoked
  if (document.getElementById('cf-analytics-beacon')) {
    return;
  }

  const script = document.createElement('script');
  script.id = 'cf-analytics-beacon';
  script.defer = true;
  script.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  script.setAttribute('data-cf-beacon', JSON.stringify({ token, spa }));
  document.head.appendChild(script);
}
