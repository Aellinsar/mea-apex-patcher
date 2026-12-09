/**
 * Cloudflare Web Analytics initialization service.
 * Cookieless, GDPR-compliant performance and traffic metrics.
 */

import { mountCloudflareBeacon } from '../utils/analytics';

export const CLOUDFLARE_ANALYTICS_TOKEN = '60443bb2a7b040fc929638f3955614d6';

/**
 * Dynamically mounts the Cloudflare Web Analytics beacon script in production environments.
 * Ensures zero beacon traffic is sent from local dev servers (localhost:3005), dev tunnels,
 * preview servers, or test runners.
 */
export function initCloudflareAnalytics(isProd?: boolean): void {
  mountCloudflareBeacon(CLOUDFLARE_ANALYTICS_TOKEN, isProd !== undefined ? { isProd } : undefined);
}
