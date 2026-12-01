import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const ORIG_APK_PATH = path.join(ROOT, 'local-baseline', 'apex_hq_1.18.1_orig.apk');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.bin': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function findBrowserExecutable(): string | null {
  const envBin = process.env.CHROME_BIN;
  if (envBin && fs.existsSync(envBin)) return envBin;

  const candidates =
    process.platform === 'win32'
      ? [
          path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
          path.join(
            process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
            'Google\\Chrome\\Application\\chrome.exe',
          ),
          path.join(process.env.LOCALAPPDATA ?? '', 'Google\\Chrome\\Application\\chrome.exe'),
          path.join(
            process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
            'Microsoft\\Edge\\Application\\msedge.exe',
          ),
        ]
      : process.platform === 'darwin'
        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
        : [
            '/usr/bin/google-chrome',
            '/usr/bin/google-chrome-stable',
            '/usr/bin/chromium',
            '/usr/bin/chromium-browser',
          ];

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function startDistServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      const cleanPath = decodeURIComponent(reqUrl.pathname === '/' ? '/index.html' : reqUrl.pathname);
      const safePath = path.resolve(DIST_DIR, `.${cleanPath}`);
      if (!safePath.startsWith(DIST_DIR) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      const ext = path.extname(safePath).toLowerCase();
      res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
      fs.createReadStream(safePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

function launchHeadlessBrowser(
  browserBin: string,
  userDataDir: string,
): Promise<{ proc: ChildProcess; debugPort: number }> {
  return new Promise((resolve, reject) => {
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--metrics-recording-only',
      '--password-store=basic',
      '--use-mock-keychain',
      `--user-data-dir=${userDataDir}`,
      '--remote-debugging-port=0',
    ];
    if (process.platform === 'linux') {
      args.push('--disable-dev-shm-usage');
      if (process.env.CI === 'true') {
        args.push('--no-sandbox');
      }
    }
    args.push('about:blank');

    const childEnv = { ...process.env };
    if (process.platform === 'linux') {
      delete childEnv.DBUS_SESSION_BUS_ADDRESS;
      delete childEnv.DBUS_SYSTEM_BUS_ADDRESS;
    }

    const proc = spawn(browserBin, args, {
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderrBuf = '';
    const timeout = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`Timed out waiting for Chrome DevTools endpoint. Stderr: ${stderrBuf}`));
    }, 45_000);

    proc.stderr?.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString('utf8');
      const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(stderrBuf);
      if (match) {
        clearTimeout(timeout);
        resolve({ proc, debugPort: Number(match[1]) });
      }
    });

    proc.once('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });
    proc.once('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`Browser exited prematurely (${code}). Stderr: ${stderrBuf}`));
    });
  });
}

class CdpClient {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (val: any) => void; reject: (err: Error) => void }
  >();
  readonly uncaughtErrors: string[] = [];
  readonly consoleErrors: string[] = [];

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (typeof msg.id === 'number') {
        const waiter = this.pending.get(msg.id);
        if (!waiter) return;
        this.pending.delete(msg.id);
        if (msg.error) {
          waiter.reject(new Error(`CDP ${msg.error.message}`));
        } else {
          waiter.resolve(msg.result);
        }
        return;
      }

      if (msg.method === 'Target.attachedToTarget' && msg.params?.sessionId) {
        const sid = msg.params.sessionId as string;
        void this.send('Runtime.enable', {}, sid).catch(() => {});
        void this.send('Log.enable', {}, sid).catch(() => {});
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const details = msg.params?.exceptionDetails;
        const text =
          details?.exception?.description ||
          details?.text ||
          JSON.stringify(details);
        this.uncaughtErrors.push(text);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        if (msg.params?.type === 'error') {
          const text = (msg.params.args ?? [])
            .map((a: any) => a.description || a.value || a.type)
            .join(' ');
          this.consoleErrors.push(text);
        }
      }
    });
  }

  static async connect(wsUrl: string): Promise<CdpClient> {
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve(), { once: true });
      ws.addEventListener('error', () => reject(new Error(`Failed to open CDP WebSocket ${wsUrl}`)), {
        once: true,
      });
    });
    return new CdpClient(ws);
  }

  send(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<any> {
    const id = this.nextId++;
    const payload: Record<string, unknown> = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  async evalJson<T>(expression: string): Promise<T> {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ||
          res.exceptionDetails.text ||
          'Runtime.evaluate exception',
      );
    }
    return res.result.value as T;
  }

  close() {
    this.ws.close();
  }
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

test('Real headless Chrome E2E: built dist/ app validates files and patches APK via Web Worker', async (t) => {
  if (!fs.existsSync( path.join(DIST_DIR, 'index.html') )) {
    t.skip('dist/index.html not built yet');
    return;
  }
  const browserBin = findBrowserExecutable();
  if (!browserBin) {
    t.skip('No local Chrome/Chromium/Edge binary found');
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mea-chrome-e2e-'));
  const { server, baseUrl } = await startDistServer();
  let browserProc: ChildProcess | null = null;
  let cdp: CdpClient | null = null;

  try {
    const launched = await launchHeadlessBrowser(browserBin, path.join(tmpDir, 'profile'));
    browserProc = launched.proc;

    const targetsResp = await fetch(`http://127.0.0.1:${launched.debugPort}/json/list`);
    const targets = (await targetsResp.json()) as Array<{ type: string; webSocketDebuggerUrl: string }>;
    const pageTarget = targets.find((x) => x.type === 'page');
    assert.ok(pageTarget?.webSocketDebuggerUrl, 'Expected a page target in Chrome DevTools');

    cdp = await CdpClient.connect(pageTarget.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('DOM.enable');
    await cdp.send('Log.enable');
    await cdp.send('Target.setAutoAttach', {
      autoAttach: true,
      waitForDebuggerOnStart: false,
      flatten: true,
    });

    await cdp.send('Page.navigate', { url: baseUrl });

    // Wait for React app + file input to mount
    for (let i = 0; i < 50; i++) {
      const ready = await cdp.evalJson<boolean>(
        `Boolean(document.querySelector('input[accept*=".apk"]'))`,
      );
      if (ready) break;
      await sleep(100);
    }

    const setInputFile = async (filePath: string, selector = 'input[accept*=".apk"]') => {
      const doc = await cdp!.send('DOM.getDocument', { depth: 0 });
      const node = await cdp!.send('DOM.querySelector', {
        nodeId: doc.root.nodeId,
        selector,
      });
      assert.ok(node.nodeId, `Could not locate ${selector} in DOM`);
      await cdp!.send('DOM.setFileInputFiles', {
        nodeId: node.nodeId,
        files: [filePath],
      });
    };

    // Scenario A: Non-APK file surfaces validation error cleanly with zero uncaught exceptions
    const badApkPath = path.join(tmpDir, 'not_an_apk.apk');
    fs.writeFileSync(badApkPath, 'not-a-valid-zip');
    await setInputFile(badApkPath);

    let sawValidationError = false;
    for (let i = 0; i < 40; i++) {
      const bodyText = await cdp.evalJson<string>(`document.body.innerText`);
      if (/End of Central Directory|Unable to parse ZIP|not a valid/i.test(bodyText)) {
        sawValidationError = true;
        break;
      }
      await sleep(100);
    }
    assert.equal(sawValidationError, true, 'Expected invalid APK error banner in UI');
    assert.deepEqual(cdp.uncaughtErrors, [], 'Expected zero uncaught JS exceptions on invalid APK');

    // Scenario B: Full 91.7 MiB stock v1.18.1 APK Web Worker E2E patch in real Chrome
    if (fs.existsSync(ORIG_APK_PATH)) {
      await setInputFile(ORIG_APK_PATH);

      let patchBtnReady = false;
      for (let i = 0; i < 100; i++) {
        const state = await cdp.evalJson<{ ready: boolean; text: string }>(`(() => {
          const btns = Array.from(document.querySelectorAll('button'));
          const patchBtn = btns.find(b => b.textContent && b.textContent.includes('Patch APK'));
          return {
            ready: Boolean(patchBtn && !patchBtn.disabled),
            text: document.body.innerText,
          };
        })()`);
        if (state.ready) {
          patchBtnReady = true;
          break;
        }
        await sleep(150);
      }
      assert.equal(patchBtnReady, true, 'Expected Patch APK button to enable after APK validation');

      // Click the real Patch APK button in Chrome
      await cdp.evalJson<void>(`(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const patchBtn = btns.find(b => b.textContent && b.textContent.includes('Patch APK'));
        if (!patchBtn) throw new Error('Patch APK button missing');
        patchBtn.click();
      })()`);

      const observedMessages = new Set<string>();
      let completed = false;
      const deadline = Date.now() + 60_000;

      while (Date.now() < deadline) {
        if (cdp.uncaughtErrors.length > 0) {
          assert.fail(`Uncaught browser/worker exception during patching: ${cdp.uncaughtErrors.join('\n')}`);
        }

        const snap = await cdp.evalJson<{
          hasDownload: boolean;
          downloadHref: string;
          bodyText: string;
        }>(`(() => {
          const link = document.querySelector('a[download="MassEffect_APEX_HQ_1.18.1_arm64_patched.apk"]');
          return {
            hasDownload: Boolean(link),
            downloadHref: link ? link.getAttribute('href') || '' : '',
            bodyText: document.body.innerText,
          };
        })()`);

        for (const line of snap.bodyText.split('\n')) {
          if (
            /Reading selected APK|Downloading .* runtime pack|Validating|Patching|Injecting|Signing|Aligning|Completed in/i.test(
              line,
            )
          ) {
            observedMessages.add(line.trim());
          }
        }

        if (snap.hasDownload && snap.downloadHref.startsWith('blob:')) {
          const blobInfo = await cdp.evalJson<{ size: number; magicHex: string }>(`(async () => {
            const link = document.querySelector('a[download="MassEffect_APEX_HQ_1.18.1_arm64_patched.apk"]');
            const resp = await fetch(link.href);
            const buf = new Uint8Array(await resp.arrayBuffer());
            const magicHex = Array.from(buf.slice(0, 4)).map(b => b.toString(16).padStart(2, '0')).join('');
            return { size: buf.byteLength, magicHex };
          })()`);

          assert.equal(blobInfo.magicHex, '504b0304', 'Expected valid ZIP header on patched Blob URL');
          assert.ok(
            blobInfo.size > 90_000_000,
            `Expected patched APK Blob > 90 MB, got ${blobInfo.size}`,
          );
          assert.match(snap.bodyText, /Save Signing Key Backup \(\.json\)/);
          completed = true;
          break;
        }

        await sleep(200);
      }

      assert.equal(
        completed,
        true,
        `Timed out waiting for Chrome Web Worker patch completion. Observed: ${Array.from(observedMessages).join(' | ')}`,
      );
      assert.deepEqual(cdp.uncaughtErrors, [], 'Expected zero uncaught exceptions in Chrome E2E');
      assert.deepEqual(cdp.consoleErrors, [], 'Expected zero console.error logs in Chrome E2E');
    }
  } finally {
    try {
      await cdp?.send('Browser.close');
    } catch {
      // Ignore if CDP socket already closed
    }
    cdp?.close();
    if (browserProc?.pid) {
      if (process.platform === 'win32') {
        try {
          execFileSync('taskkill.exe', ['/T', '/F', '/PID', String(browserProc.pid)], {
            stdio: 'ignore',
          });
        } catch {
          // Process already exited
        }
      } else if (!browserProc.killed) {
        browserProc.kill('SIGKILL');
      }
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    for (let attempt = 0; attempt < 8; attempt++) {
      await sleep(250);
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
        break;
      } catch (err: any) {
        if (attempt === 7 && err?.code !== 'EPERM' && err?.code !== 'EBUSY') {
          throw err;
        }
      }
    }
  }
});
