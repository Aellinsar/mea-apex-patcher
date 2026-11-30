import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { inflateSync } from 'fflate';
import type { PatchPackManifest } from '../src/patcher/types';

const ROOT = path.resolve(import.meta.dirname, '..');

const FORBIDDEN_EXTENSIONS = new Set([
  '.apk',
  '.apks',
  '.aab',
  '.xapk',
  '.idsig',
  '.jks',
  '.keystore',
  '.p12',
  '.pfx',
  '.pem',
  '.key',
  '.token',
  '.bundle',
]);

const ALLOWED_OVERLAY_PREFIXES = [
  'Lcom/facebook/react/ReactActivity;',
  'Lcom/facebook/react/views/webview/',
  'Lcom/dieam/reactnativepushnotification/modules/',
  'Landroid/support/v4/content/WakefulBroadcastReceiver;',
];

function walkFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(p, acc);
    else acc.push(p);
  }
  return acc;
}

function readDexClassNames(dexBytes: Uint8Array): string[] {
  const buf = Buffer.from(dexBytes);
  const strOff = buf.readUInt32LE(60);
  const typeOff = buf.readUInt32LE(68);
  const clsSize = buf.readUInt32LE(96);
  const clsOff = buf.readUInt32LE(100);

  const readStr = (strIdx: number): string => {
    let p = buf.readUInt32LE(strOff + strIdx * 4);
    while ((buf[p++] & 0x80) !== 0) {
      // skip ULEB128 utf16 size
    }
    let end = p;
    while (buf[end] !== 0) end++;
    return buf.subarray(p, end).toString('utf8');
  };

  const out: string[] = [];
  for (let i = 0; i < clsSize; i++) {
    const classIdx = buf.readUInt32LE(clsOff + i * 32);
    const typeStrIdx = buf.readUInt32LE(typeOff + classIdx * 4);
    out.push(readStr(typeStrIdx));
  }
  return out;
}

test('.gitignore blocks local baseline APKs, keystores, tunnel secrets, and raw bundles', () => {
  for (const rel of [
    'local-baseline/apex_hq_1.18.1_orig.apk',
    'local-baseline/MassEffect_APEX_HQ_1.18.1_arm64_phase1_baseline.apk',
    'local-baseline/apex-hq-mod.jks',
    'some-output.apk',
    'some-signing.keystore',
    'some-origin-cert.pem',
    'tools/tunnel/config.yml',
    'tools/tunnel/runtime-config.yml',
    'tools/tunnel/token.txt',
    'tools/tunnel/constants.local.ts',
    'index.android.bundle',
  ]) {
    let ignored = false;
    try {
      execFileSync('git', ['-C', ROOT, 'check-ignore', '-q', rel]);
      ignored = true;
    } catch {
      ignored = false;
    }
    assert.equal(ignored, true, `Expected .gitignore to ignore "${rel}"`);
  }
});

test('non-ignored repo files and dist/ contain zero proprietary binaries or EA/Instabug assets', () => {
  const listed = execFileSync('git', ['-C', ROOT, 'ls-files', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8',
  })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const rel of listed) {
    const ext = path.extname(rel).toLowerCase();
    assert.equal(FORBIDDEN_EXTENSIONS.has(ext), false, `Forbidden publishable artifact tracked/unignored: ${rel}`);
    assert.equal(rel.startsWith('local-baseline/'), false, `Baseline folder leaked into git list: ${rel}`);
    assert.equal(rel.startsWith('.local-tools/'), false, `Local tools leaked into git list: ${rel}`);
    assert.equal(rel, 'tools/tunnel/config.yml' === rel ? '__leaked__' : rel, `Local tunnel config leaked: ${rel}`);
  }

  const distDir = path.join(ROOT, 'dist');
  for (const absPath of walkFiles(distDir)) {
    const ext = path.extname(absPath).toLowerCase();
    assert.equal(FORBIDDEN_EXTENSIONS.has(ext), false, `Forbidden artifact inside dist/: ${absPath}`);
  }
});

test('public/patch-pack overlay DEX contains strictly open-source React Native, PushNotification, and Support-v4 classes', () => {
  const manifestPath = path.join(ROOT, 'public', 'patch-pack', 'manifest.json');
  const packPath = path.join(ROOT, 'public', 'patch-pack', 'arm64-pack.bin');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as PatchPackManifest;
  const pack = fs.readFileSync(packPath);

  const overlayEntry = manifest.entries.find((e) => e.apkPath === 'classes.dex');
  assert.ok(overlayEntry, 'manifest.json must contain classes.dex entry');

  const overlayCompressed = pack.subarray(
    overlayEntry.offset,
    overlayEntry.offset + overlayEntry.compressedSize,
  );
  const overlayDex = inflateSync(overlayCompressed, { out: new Uint8Array(overlayEntry.uncompressedSize) });
  const classNames = readDexClassNames(overlayDex);

  assert.ok(classNames.length >= 20, `Expected >=20 overlay classes, got ${classNames.length}`);
  for (const cls of classNames) {
    const allowed = ALLOWED_OVERLAY_PREFIXES.some((p) => cls.startsWith(p));
    assert.equal(allowed, true, `Unexpected non-allowlisted class in overlay DEX: ${cls}`);
  }
});

test('source, tools, and markdown contain zero em-dashes or en-dashes', () => {
  const emDash = String.fromCharCode(0x2014);
  const enDash = String.fromCharCode(0x2013);
  const listed = execFileSync('git', ['-C', ROOT, 'ls-files', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8',
  })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const rel of listed) {
    if (rel.includes('phase1-reference')) continue;
    const file = path.join(ROOT, rel);
    const ext = path.extname(file).toLowerCase();
    if (!['.ts', '.tsx', '.js', '.mjs', '.css', '.html', '.md', '.yml', '.yaml'].includes(ext)) continue;
    const text = fs.readFileSync(file, 'utf8');
    assert.equal(text.includes(emDash), false, `Found U+2014 em-dash in ${rel}`);
    assert.equal(text.includes(enDash), false, `Found U+2013 en-dash in ${rel}`);
  }
});
