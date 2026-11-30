import fs from 'node:fs';
import path from 'node:path';
import { validateSigningKeyMaterial } from '../src/patcher/apkSigner';
import { patchApk } from '../src/patcher/patchApk';
import type { PatchPackManifest, SigningKeyMaterial } from '../src/patcher/types';

const ROOT = path.resolve(import.meta.dirname, '..');
const LOCAL_KEY_CACHE = path.join(ROOT, 'local-baseline', 'cli-signing-key.json');

function loadCachedSigningKey(): SigningKeyMaterial | null {
  if (!fs.existsSync(LOCAL_KEY_CACHE)) return null;
  try {
    return validateSigningKeyMaterial(JSON.parse(fs.readFileSync(LOCAL_KEY_CACHE, 'utf8')));
  } catch {
    return null;
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length < 2) {
    console.error('Usage: npx tsx tools/patchCli.ts <input-stock.apk> <output-patched.apk>');
    process.exit(1);
  }

  const inPath = path.resolve(args[0]);
  const outPath = path.resolve(args[1]);
  const manifestPath = path.join(ROOT, 'public', 'patch-pack', 'manifest.json');
  const packPath = path.join(ROOT, 'public', 'patch-pack', 'arm64-pack.bin');

  const apkBytes = new Uint8Array(fs.readFileSync(inPath));
  const patchPackManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as PatchPackManifest;
  const patchPackBin = new Uint8Array(fs.readFileSync(packPath));
  const cachedKey = loadCachedSigningKey();

  const res = await patchApk({
    apkBytes,
    patchPackManifest,
    patchPackBin,
    signingKey: cachedKey,
    onProgress: (ev) => {
      console.log(`[${String(ev.progress).padStart(3, ' ')}%] [${ev.stage}] ${ev.message} (${ev.elapsedMs}ms)`);
    },
  });

  if (!cachedKey && fs.existsSync(path.dirname(LOCAL_KEY_CACHE))) {
    fs.writeFileSync(LOCAL_KEY_CACHE, JSON.stringify(res.signingKey, null, 2) + '\n', 'utf8');
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, res.apkBytes);

  console.log('Done:', {
    outputPath: outPath,
    outputSizeBytes: res.stats.outputSize,
    outputSha256: res.outputSha256,
    certSha256: res.certSha256,
    totalMs: res.stats.totalMs,
    stageTimingsMs: res.stageTimingsMs,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
