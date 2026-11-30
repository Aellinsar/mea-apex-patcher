import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deflateSync } from 'fflate';
import type { PatchPackEntry, PatchPackManifest } from '../src/patcher/types';
import { crc32 } from '../src/patcher/zipCodec';

const ROOT = path.resolve(import.meta.dirname, '..');
const SMALI_DIR = path.join(ROOT, 'natives', 'smali');
const ARM64_DIR = path.join(ROOT, 'natives', 'arm64-v8a');
const SMALI_JAR = path.join(ROOT, '.local-tools', 'smali-2.5.2.jar');
const PACK_DIR = path.join(ROOT, 'public', 'patch-pack');
const JAVA = process.env.JAVA_HOME
  ? path.join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
  : 'C:/Program Files/Microsoft/jdk-25.0.5.21-hotspot/bin/java.exe';

function hashSha256(buf: Uint8Array): { hex: string; base64: string } {
  const digest = crypto.createHash('sha256').update(buf).digest();
  return {
    hex: digest.toString('hex'),
    base64: digest.toString('base64'),
  };
}

function buildOverlayDex(): Uint8Array {
  if (!fs.existsSync(SMALI_DIR)) {
    throw new Error(`Missing open-source smali directory at ${SMALI_DIR}`);
  }
  if (!fs.existsSync(SMALI_JAR)) {
    throw new Error(`Missing smali jar at ${SMALI_JAR}`);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mea-overlay-dex-'));
  try {
    const dexPath = path.join(tmp, 'overlay_classes.dex');
    execFileSync(JAVA, ['-jar', SMALI_JAR, 'a', SMALI_DIR, '-o', dexPath], { stdio: 'inherit' });
    return new Uint8Array(fs.readFileSync(dexPath));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export function buildPatchPack(): PatchPackManifest {
  const overlayDex = buildOverlayDex();
  const soNames = fs
    .readdirSync(ARM64_DIR)
    .filter((f) => f.endsWith('.so'))
    .sort();
  if (soNames.length !== 14) {
    throw new Error(`Expected 14 arm64-v8a .so files in ${ARM64_DIR}, found ${soNames.length}`);
  }

  const sources: Array<{ apkPath: string; raw: Uint8Array }> = [
    { apkPath: 'classes.dex', raw: overlayDex },
    ...soNames.map((name) => ({
      apkPath: `lib/arm64-v8a/${name}`,
      raw: new Uint8Array(fs.readFileSync(path.join(ARM64_DIR, name))),
    })),
  ];

  const chunks: Uint8Array[] = [];
  const entries: PatchPackEntry[] = [];
  let offset = 0;

  for (const src of sources) {
    const compressed = deflateSync(src.raw, { level: 9 });
    const digest = hashSha256(src.raw);
    entries.push({
      apkPath: src.apkPath,
      offset,
      compressedSize: compressed.length,
      uncompressedSize: src.raw.length,
      crc32: crc32(src.raw) >>> 0,
      sha256Hex: digest.hex,
      sha256Base64: digest.base64,
    });
    chunks.push(compressed);
    offset += compressed.length;
  }

  const packBin = Buffer.concat(chunks);
  const manifest: PatchPackManifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    overlayDexSize: overlayDex.length,
    totalCompressedBytes: packBin.length,
    entries,
  };

  fs.mkdirSync(PACK_DIR, { recursive: true });
  fs.writeFileSync(path.join(PACK_DIR, 'arm64-pack.bin'), packBin);
  fs.writeFileSync(path.join(PACK_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  console.log(
    `Built patch pack: ${entries.length} entries (${overlayDex.length} B overlay DEX + ${soNames.length} libs) -> ${(packBin.length / (1024 * 1024)).toFixed(2)} MiB`,
  );
  return manifest;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  buildPatchPack();
}
