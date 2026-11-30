/**
 * Hardened Cloudflare Tunnel + Vite Dev Server Runner (`npm run net` / `net:gameday` / `net:all`).
 *
 * Combines Lab 151's Vite runner with ESTA/OortLAN runtime safeguards:
 * - Confined config/credentials path validation (rejects UNC, `..`, reserved names, and symlinks)
 * - Synthesized clean `runtime-config.yml` targeting strictly `http://127.0.0.1:3005` + `http_status:404`
 * - Scrubbed minimal child environment + secret/path redaction in connector logs
 * - HTTP/2 + IPv4 edge transport (`--protocol http2 --edge-ip-version 4 --no-autoupdate`)
 * - La Liga / Spanish ISP match-day auto-detection (`--gameday` to force WARP fallback tier on)
 */
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { DEV_SERVER_PORT } from '../../vite.config.ts';
import { DEFAULT_ALLOW_LIST, DEFAULT_PROBE_HOST, GAMEDAY_ALLOW_LIST } from './constants.ts';
import { maskIpForLog } from './ipMatcher.ts';
import { checkIspMatchBlock, detectHomeWanIps, type BlackoutModePolicy } from './ispProbe.ts';

const PROJECT_ROOT = path.resolve(import.meta.dirname, '../..');
const TUNNEL_DIR = path.resolve(import.meta.dirname);

const TUNNEL_UUID_REGEX = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const PUBLIC_HOSTNAME_REGEX = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

const RESERVED_WINDOWS_NAMES = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

const ALLOWED_CHILD_ENV_KEYS = [
  'SYSTEMROOT',
  'WINDIR',
  'COMSPEC',
  'PATHEXT',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'PROGRAMDATA',
  'HOME',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
];

function resolveCloudflaredBinary(): string {
  const candidates = [
    process.env.CLOUDFLARED_PATH?.trim(),
    'C:\\Program Files\\cloudflared\\cloudflared.exe',
    'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
    path.join(os.homedir(), 'AppData', 'Local', 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'),
    path.join(os.homedir(), '.cloudflared', 'cloudflared.exe'),
    path.join(os.homedir(), '.cloudflared', 'cloudflared'),
    '/usr/local/bin/cloudflared',
    '/opt/homebrew/bin/cloudflared',
    '/usr/bin/cloudflared',
  ].filter((c): c is string => Boolean(c));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && !fs.lstatSync(candidate).isSymbolicLink()) {
      return candidate;
    }
  }
  return 'cloudflared';
}

export function validateConfinedTunnelFilePath(
  rawInputPath: string,
  allowedExtensions: string[],
  allowedRoots?: string[],
): string {
  const trimmed = rawInputPath.trim();
  if (!trimmed || trimmed.length > 512) {
    throw new Error('Tunnel file path is empty or exceeds maximum length.');
  }
  if (trimmed.startsWith('\\\\') || trimmed.startsWith('//')) {
    throw new Error('UNC network paths are forbidden for tunnel configuration files.');
  }

  for (const rawSeg of trimmed.split(/[\\/]/).filter(Boolean)) {
    if (rawSeg === '..') {
      throw new Error("Parent directory traversal ('..') is forbidden in tunnel paths.");
    }
    const stem = path.parse(rawSeg).name.toUpperCase();
    if (RESERVED_WINDOWS_NAMES.has(stem)) {
      throw new Error('Reserved device names are forbidden in tunnel paths.');
    }
  }

  let expanded = trimmed;
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    expanded = path.join(os.homedir(), trimmed.slice(2));
  } else if (!path.isAbsolute(trimmed)) {
    expanded = path.join(TUNNEL_DIR, trimmed);
  }

  const canonical = path.resolve(expanded);
  const lowerExt = path.extname(canonical).toLowerCase();
  if (!allowedExtensions.includes(lowerExt)) {
    throw new Error(`Tunnel file must end with ${allowedExtensions.join(' or ')}.`);
  }

  const roots = (
    allowedRoots ?? [TUNNEL_DIR, path.join(os.homedir(), '.cloudflared')]
  ).map((r) => path.resolve(r));

  const insideAllowed = roots.some((root) => {
    const prefix = root.endsWith(path.sep) ? root : root + path.sep;
    return canonical.toLowerCase().startsWith(prefix.toLowerCase());
  });
  if (!insideAllowed) {
    throw new Error('Tunnel config and credentials must reside inside tools/tunnel or ~/.cloudflared.');
  }

  if (!fs.existsSync(canonical)) {
    throw new Error(`Tunnel file not found: ${path.basename(canonical)}`);
  }

  const stat = fs.lstatSync(canonical);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error('Symlinks and non-regular files are forbidden for tunnel config/credentials.');
  }
  if (stat.size > 65_536) {
    throw new Error('Tunnel file exceeds maximum allowed size (64 KB).');
  }

  return canonical;
}

function parseSourceConfigYaml(configPath: string): {
  tunnelId: string | null;
  credentialsFile: string | null;
  hostname: string | null;
} {
  let tunnelId: string | null = null;
  let credentialsFile: string | null = null;
  let hostname: string | null = null;

  const lines = fs.readFileSync(configPath, 'utf-8').split(/\r?\n/).slice(0, 200);
  const stripScalar = (raw: string): string => {
    const clean = raw.replace(/#.*$/, '').trim();
    if (
      clean.length >= 2 &&
      ((clean.startsWith('"') && clean.endsWith('"')) ||
        (clean.startsWith("'") && clean.endsWith("'")))
    ) {
      return clean.slice(1, -1).replace(/\\\\/g, '\\').trim();
    }
    return clean;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (!tunnelId && /^tunnel:/i.test(line)) {
      tunnelId = stripScalar(line.slice('tunnel:'.length));
    } else if (!credentialsFile && /^credentials-file:/i.test(line)) {
      credentialsFile = stripScalar(line.slice('credentials-file:'.length));
    } else if (!hostname) {
      const trimmedDash = line.replace(/^[-\s]+/, '');
      if (/^hostname:/i.test(trimmedDash)) {
        const candidate = stripScalar(trimmedDash.slice('hostname:'.length)).toLowerCase();
        if (PUBLIC_HOSTNAME_REGEX.test(candidate)) {
          hostname = candidate;
        }
      }
    }
  }

  return { tunnelId, credentialsFile, hostname };
}

function isPortInUse(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (inUse: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(inUse);
    };
    socket.once('error', () => finish(false));
    socket.setTimeout(400, () => finish(false));
    socket.connect(port, '127.0.0.1', () => finish(true));
  });
}

function freePortSync(port: number): void {
  if (process.platform === 'win32') {
    try {
      execSync(
        `powershell -NoProfile -Command "$conn = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue; if ($conn) { $conn | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue } }"`,
        { stdio: 'ignore' },
      );
    } catch {
      // Ignore if port already free
    }
  }
}

function scrubConnectorLine(line: string, secrets: string[], binaryPath: string): string {
  let out = line;
  for (const s of secrets) {
    if (s) out = out.split(s).join('[REDACTED]');
  }
  out = out.split(TUNNEL_DIR).join('.');
  out = out.split(os.homedir()).join('~');
  if (binaryPath) out = out.split(binaryPath).join(path.basename(binaryPath));
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const isAllMode = args.includes('--all');
  const isForceGameday = args.includes('--gameday') || process.env.TUNNEL_BLACKOUT_POLICY?.toUpperCase() === 'FORCE_ON';
  const isStrictOff = args.includes('--strict') || process.env.TUNNEL_BLACKOUT_POLICY?.toUpperCase() === 'OFF';
  const isQuickMode = args.includes('--quick');

  const blackoutPolicy: BlackoutModePolicy = isStrictOff
    ? 'OFF'
    : isForceGameday
      ? 'FORCE_ON'
      : 'AUTO_DETECT';

  const cloudflaredPath = resolveCloudflaredBinary();
  const viteCliPath = path.resolve(PROJECT_ROOT, 'node_modules/vite/bin/vite.js');

  let allowedIpsEnv = '';
  if (isAllMode) {
    console.log('\n[Security] PUBLIC MODE ACTIVE: Tunnel is open to all external IPs (--all).\n');
    allowedIpsEnv = '*';
  } else {
    console.log('\n[Security] Probing Cloudflare Edge & resolving Home WAN IP allowlist...');
    const [edgeProbe, wanResult] = await Promise.all([
      blackoutPolicy === 'OFF'
        ? Promise.resolve({ blocked: false, isTimeout: false, detail: 'Blackout policy OFF' })
        : checkIspMatchBlock(DEFAULT_PROBE_HOST, 1500),
      detectHomeWanIps(3000),
    ]);

    if (wanResult.hostWarpActive) {
      console.warn(
        '[Security] Host Cloudflare WARP egress detected (warp=on/plus); skipping automatic Home WAN IP update so shared WARP exit CIDRs are not treated as static Home WAN IPs.',
      );
    }

    const combined = [...wanResult.ips];
    let extraIps: string[] = [];

    if (process.env.EXTRA_ALLOWED_IPS) {
      extraIps = process.env.EXTRA_ALLOWED_IPS.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (blackoutPolicy === 'FORCE_ON') {
      console.log(
        '[La Liga / Match-Day Mode: FORCE_ON] Enabled Adaptive WARP allowlist (2a09:bac0::/28, 104.28.0.0/16) with regional PoP + session cookie pinning.',
      );
      extraIps = [...DEFAULT_ALLOW_LIST, ...GAMEDAY_ALLOW_LIST];
    } else if (edgeProbe.blocked) {
      console.log(
        `[ISP Match-Day Block Detected] ${edgeProbe.detail} -> Auto-enabled Adaptive WARP allowlist (2a09:bac0::/28, 104.28.0.0/16).`,
      );
      extraIps = [...DEFAULT_ALLOW_LIST, ...GAMEDAY_ALLOW_LIST];
    } else {
      console.log(
        `[Direct Edge Clear] ${edgeProbe.detail} -> Strict Home WAN IP allowlist active (live 60s + first-tap match-day auto-detect armed).`,
      );
      extraIps = [...DEFAULT_ALLOW_LIST];
    }

    for (const ip of extraIps) {
      if (ip && !combined.includes(ip)) combined.push(ip);
    }

    if (combined.length > 0) {
      allowedIpsEnv = combined.join(',');
      console.log(
        `[Security] Allowed IP(s)/Ranges: ${combined.map((ip) => maskIpForLog(ip)).join(', ')}\n`,
      );
    } else {
      console.warn(
        '[Security] No external Home WAN IP resolved; enforcing loopback/WARP-policy fallback (use --gameday for WARP or --all for public).\n',
      );
      allowedIpsEnv = blackoutPolicy === 'FORCE_ON' ? GAMEDAY_ALLOW_LIST.join(',') : '127.0.0.1,::1';
    }
  }

  // Prepare cloudflared launch arguments & confined runtime-config.yml
  const secretsToRedact: string[] = [];
  const childTunnelEnv: Record<string, string> = {};
  for (const key of ALLOWED_CHILD_ENV_KEYS) {
    const val = process.env[key];
    if (val) childTunnelEnv[key] = val;
  }

  let publicHostname: string | null = null;
  let tunnelArgs: string[];

  const tokenFileCandidate = path.join(TUNNEL_DIR, 'token.txt');
  const rawToken =
    process.env.CLOUDFLARE_TUNNEL_TOKEN?.trim() ||
    (fs.existsSync(tokenFileCandidate)
      ? fs.readFileSync(validateConfinedTunnelFilePath(tokenFileCandidate, ['.txt']), 'utf-8').trim()
      : '');

  const localConfigCandidate = path.join(TUNNEL_DIR, 'config.yml');

  if (!isQuickMode && rawToken) {
    if (/\s/.test(rawToken)) {
      throw new Error('CLOUDFLARE_TUNNEL_TOKEN must not contain whitespace.');
    }
    childTunnelEnv.TUNNEL_TOKEN = rawToken;
    secretsToRedact.push(rawToken);
    publicHostname = process.env.TUNNEL_PUBLIC_HOSTNAME?.trim().toLowerCase() || null;
    tunnelArgs = [
      'tunnel',
      '--no-autoupdate',
      '--metrics',
      '127.0.0.1:0',
      '--protocol',
      'http2',
      '--edge-ip-version',
      '4',
      'run',
    ];
  } else if (!isQuickMode && fs.existsSync(localConfigCandidate)) {
    const safeCfgPath = validateConfinedTunnelFilePath(localConfigCandidate, ['.yml', '.yaml']);
    const parsed = parseSourceConfigYaml(safeCfgPath);
    if (!parsed.tunnelId || !TUNNEL_UUID_REGEX.test(parsed.tunnelId)) {
      throw new Error("tools/tunnel/config.yml must specify a valid 'tunnel: <uuid>' identifier.");
    }
    if (!parsed.hostname || !PUBLIC_HOSTNAME_REGEX.test(parsed.hostname)) {
      throw new Error('tools/tunnel/config.yml must specify a valid public ingress hostname.');
    }

    const credCandidate =
      parsed.credentialsFile || path.join(os.homedir(), '.cloudflared', `${parsed.tunnelId}.json`);
    const safeCredsPath = validateConfinedTunnelFilePath(credCandidate, ['.json']);
    secretsToRedact.push(parsed.tunnelId);

    const escapedCreds = safeCredsPath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const runtimeYamlPath = path.join(TUNNEL_DIR, 'runtime-config.yml');
    if (fs.existsSync(runtimeYamlPath) && fs.lstatSync(runtimeYamlPath).isSymbolicLink()) {
      throw new Error('Refusing to overwrite symlinked runtime-config.yml.');
    }

    const runtimeYaml =
      `tunnel: ${parsed.tunnelId}\n` +
      `credentials-file: "${escapedCreds}"\n` +
      `ingress:\n` +
      `  - hostname: ${parsed.hostname}\n` +
      `    service: http://127.0.0.1:${DEV_SERVER_PORT}\n` +
      `  - service: http_status:404\n`;
    fs.writeFileSync(runtimeYamlPath, runtimeYaml, { encoding: 'utf-8', mode: 0o600 });

    publicHostname = parsed.hostname;
    tunnelArgs = [
      'tunnel',
      '--config',
      runtimeYamlPath,
      '--no-autoupdate',
      '--metrics',
      '127.0.0.1:0',
      '--protocol',
      'http2',
      '--edge-ip-version',
      '4',
      'run',
      '--cred-file',
      safeCredsPath,
      parsed.tunnelId,
    ];
  } else {
    console.log('[Tunnel] No tools/tunnel/config.yml or token found; starting Quick Tunnel (*.trycloudflare.com)...');
    tunnelArgs = [
      'tunnel',
      '--no-autoupdate',
      '--metrics',
      '127.0.0.1:0',
      '--protocol',
      'http2',
      '--edge-ip-version',
      '4',
      '--url',
      `http://127.0.0.1:${DEV_SERVER_PORT}`,
    ];
  }

  if (await isPortInUse(DEV_SERVER_PORT)) {
    console.log(`[Vite] Port ${DEV_SERVER_PORT} in use; freeing port before starting tunnel-guarded dev server...`);
    freePortSync(DEV_SERVER_PORT);
    await new Promise((r) => setTimeout(r, 500));
  }

  console.log(
    `[MEA APEX Patcher] Starting Vite (:${DEV_SERVER_PORT}) + Cloudflared (${publicHostname ? `https://${publicHostname}` : 'quick-tunnel'}, policy=${blackoutPolicy})...\n`,
  );

  const vite = spawn(process.execPath, [viteCliPath, '--host', '0.0.0.0', `--port=${DEV_SERVER_PORT}`], {
    cwd: PROJECT_ROOT,
    stdio: 'inherit',
    shell: false,
    env: {
      ...process.env,
      TUNNEL_ALLOWED_IPS: allowedIpsEnv,
      TUNNEL_BLACKOUT_POLICY: blackoutPolicy,
      ...(publicHostname ? { TUNNEL_PUBLIC_HOSTNAME: publicHostname } : {}),
    },
  });

  const tunnel = spawn(cloudflaredPath, tunnelArgs, {
    cwd: TUNNEL_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
    env: childTunnelEnv,
  });

  const handleTunnelStream = (stream: NodeJS.ReadableStream | null) => {
    if (!stream) return;
    readline.createInterface({ input: stream }).on('line', (rawLine) => {
      const clean = scrubConnectorLine(rawLine, secretsToRedact, cloudflaredPath);
      console.log(`[cloudflared] ${clean}`);
    });
  };
  handleTunnelStream(tunnel.stdout);
  handleTunnelStream(tunnel.stderr);

  tunnel.on('error', (err) => {
    console.error(`[cloudflared] Failed to launch connector: ${err.message}`);
  });

  let shuttingDown = false;
  const cleanup = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\n[MEA APEX Patcher] Shutting down Vite and Cloudflare Tunnel...');
    try {
      if (process.platform === 'win32') {
        if (vite.pid) spawn('taskkill', ['/pid', String(vite.pid), '/f', '/t'], { shell: false });
        if (tunnel.pid) spawn('taskkill', ['/pid', String(tunnel.pid), '/f', '/t'], { shell: false });
      } else {
        vite.kill('SIGINT');
        tunnel.kill('SIGINT');
      }
    } catch {
      // Ignore exit races
    }
    process.exit(0);
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  process.on('SIGQUIT', cleanup);
}

const isDirectEntry =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isDirectEntry) {
  main().catch((err) => {
    console.error('Fatal error starting tunnel runner:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
