import { deflateSync } from 'fflate';
import {
  bytesToBase64,
  bytesToHex,
  generateSigningKey,
  sha256Bytes,
  signApkV1AndV2,
  type SignableZipItem,
} from './apkSigner';
import { validateInputApk } from './apkValidator';
import { patchIndexAndroidBundle } from './bundlePatcher';
import { patchAndroidManifest } from './manifestPatcher';
import type {
  PatchApkResult,
  PatchPackManifest,
  PatchProgressEvent,
  PatchStage,
  SigningKeyMaterial,
} from './types';
import { crc32, inflateEntry, type ZipEntry } from './zipCodec';

export interface PatchApkOptions {
  apkBytes: Uint8Array;
  patchPackManifest: PatchPackManifest;
  patchPackBin: Uint8Array;
  signingKey?: SigningKeyMaterial | null;
  onProgress?: (event: PatchProgressEvent) => void;
}

const SIGNATURE_META_RE = /^META-INF\/.*\.(SF|DSA|RSA|EC)$/i;

/**
 * Patch an untouched v1.18.1 APEX HQ APK completely in memory using only
 * open-source arm64 native libraries and deterministic runtime overlays.
 */
export async function patchApk(options: PatchApkOptions): Promise<PatchApkResult> {
  const { apkBytes, patchPackManifest, patchPackBin, onProgress } = options;
  const startedAt = performance.now();
  const stageTimingsMs: Partial<Record<PatchStage, number>> = {};

  let stageStart = startedAt;
  const report = (stage: PatchStage, progress: number, message: string) => {
    const now = performance.now();
    onProgress?.({ stage, progress, message, elapsedMs: Math.round(now - startedAt) });
  };
  const markStageEnd = (stage: PatchStage) => {
    const now = performance.now();
    stageTimingsMs[stage] = Math.round(now - stageStart);
    stageStart = now;
  };

  report('validating', 5, 'Inspecting APK headers, package identity, and checksums...');
  const {
    validation,
    entries,
    manifestEntry,
    dexEntry,
    bundleEntry,
    manifestBytes,
    bundleBytes,
    dexBytes,
  } = await validateInputApk(apkBytes);

  if (!validation.valid || !manifestEntry || !dexEntry || !bundleEntry || !manifestBytes || !bundleBytes || !dexBytes) {
    throw new Error(validation.errors[0] || 'Input APK failed validation.');
  }
  markStageEnd('validating');

  report('manifest', 18, 'Updating AndroidManifest.xml (API 21..34, POST_NOTIFICATIONS, exported flags & Apache HTTP legacy)...');
  const patchedManifest = patchAndroidManifest(manifestBytes);
  const patchedManifestShaB64 = bytesToBase64(await sha256Bytes(patchedManifest));
  markStageEnd('manifest');

  report('bundle', 32, 'Patching JS bundle (2-stage EA Help SSO, Orbit session refresh & Strike Team fixes)...');
  const patchedBundle = patchIndexAndroidBundle(bundleBytes);
  const patchedBundleShaB64 = bytesToBase64(await sha256Bytes(patchedBundle));
  const patchedBundleCompressed =
    bundleEntry.method === 0 ? patchedBundle : deflateSync(patchedBundle, { level: 6 });
  markStageEnd('bundle');

  report('natives', 48, 'Injecting 14 open-source arm64-v8a libraries and overlay DEX layer...');

  const signables: SignableZipItem[] = [];
  const overlayEntry = patchPackManifest.entries.find((e) => e.apkPath === 'classes.dex');
  if (!overlayEntry) {
    throw new Error('Patch pack manifest missing overlay classes.dex entry.');
  }

  const overlaySlice = patchPackBin.subarray(
    overlayEntry.offset,
    overlayEntry.offset + overlayEntry.compressedSize,
  );
  signables.push({
    item: {
      kind: 'raw',
      name: 'classes.dex',
      compressedData: overlaySlice,
      method: 8,
      crc32: overlayEntry.crc32 >>> 0,
      uncompressedSize: overlayEntry.uncompressedSize >>> 0,
    },
    uncompressedSha256Base64: overlayEntry.sha256Base64,
  });

  // Shift user's untouched classes.dex to classes2.dex as its original compressed slice!
  const origDexShaB64 = bytesToBase64(await sha256Bytes(dexBytes));
  signables.push({
    item: {
      kind: 'raw',
      name: 'classes2.dex',
      compressedData: dexEntry.compressedData,
      method: dexEntry.method,
      crc32: dexEntry.crc32,
      uncompressedSize: dexEntry.uncompressedSize,
      modTime: dexEntry.modTime,
      modDate: dexEntry.modDate,
      flags: dexEntry.flags,
      versionMadeBy: dexEntry.versionMadeBy,
      externalAttrs: dexEntry.externalAttrs,
      commentBytes: dexEntry.commentBytes,
    },
    uncompressedSha256Base64: origDexShaB64,
  });

  const passthroughEntries: ZipEntry[] = [];
  let rawCopiedEntries = 1; // classes2.dex already copied raw

  for (const e of entries) {
    const n = e.name;
    if (
      n === 'META-INF/MANIFEST.MF' ||
      SIGNATURE_META_RE.test(n) ||
      n.startsWith('lib/') ||
      n === 'classes.dex'
    ) {
      continue;
    }

    if (n === 'AndroidManifest.xml') {
      const compressedManifest =
        e.method === 0 ? patchedManifest : deflateSync(patchedManifest, { level: 9 });
      signables.push({
        item: {
          kind: 'raw',
          name: 'AndroidManifest.xml',
          compressedData: compressedManifest,
          method: e.method,
          crc32: crc32(patchedManifest),
          uncompressedSize: patchedManifest.length,
          modTime: e.modTime,
          modDate: e.modDate,
        },
        uncompressedSha256Base64: patchedManifestShaB64,
      });
      continue;
    }

    if (n === 'assets/index.android.bundle') {
      signables.push({
        item: {
          kind: 'raw',
          name: 'assets/index.android.bundle',
          compressedData: patchedBundleCompressed,
          method: e.method,
          crc32: crc32(patchedBundle),
          uncompressedSize: patchedBundle.length,
          modTime: e.modTime,
          modDate: e.modDate,
        },
        uncompressedSha256Base64: patchedBundleShaB64,
      });
      continue;
    }

    passthroughEntries.push(e);
    rawCopiedEntries++;
  }

  // Hash unmodified stock entries in bounded batches to compute MANIFEST.MF digests without spiking memory.
  const hashBatchSize = 32;
  for (let i = 0; i < passthroughEntries.length; i += hashBatchSize) {
    const batch = passthroughEntries.slice(i, i + hashBatchSize);
    const digests = await Promise.all(
      batch.map((entry) => sha256Bytes(inflateEntry(entry))),
    );
    for (let j = 0; j < batch.length; j++) {
      const e = batch[j];
      signables.push({
        item: {
          kind: 'raw',
          name: e.name,
          nameBytes: e.nameBytes,
          compressedData: e.compressedData,
          method: e.method,
          crc32: e.crc32,
          uncompressedSize: e.uncompressedSize,
          modTime: e.modTime,
          modDate: e.modDate,
          flags: e.flags,
          versionMadeBy: e.versionMadeBy,
          externalAttrs: e.externalAttrs,
          commentBytes: e.commentBytes,
        },
        uncompressedSha256Base64: bytesToBase64(digests[j]),
      });
    }
    if (i % 512 === 0 && passthroughEntries.length > 0) {
      const frac = 48 + Math.round((i / passthroughEntries.length) * 24);
      report('natives', frac, `Hashing stock resources (${i}/${passthroughEntries.length})...`);
    }
  }

  let nativeLibsInjected = 0;
  for (const packEntry of patchPackManifest.entries) {
    if (packEntry.apkPath === 'classes.dex') continue;
    const slice = patchPackBin.subarray(
      packEntry.offset,
      packEntry.offset + packEntry.compressedSize,
    );
    signables.push({
      item: {
        kind: 'raw',
        name: packEntry.apkPath,
        compressedData: slice,
        method: 8,
        crc32: packEntry.crc32 >>> 0,
        uncompressedSize: packEntry.uncompressedSize >>> 0,
      },
      uncompressedSha256Base64: packEntry.sha256Base64,
    });
    nativeLibsInjected++;
  }
  markStageEnd('natives');

  const signingKey = options.signingKey ?? (await generateSigningKey());

  const finalApkBytes = await signApkV1AndV2(signables, signingKey, (phase) => {
    if (phase === 'signing-v1') {
      report('signing-v1', 78, 'Generating APK Signature Scheme v1 (JAR MANIFEST.MF / CERT.SF / CERT.RSA)...');
    } else {
      markStageEnd('signing-v1');
      report('signing-v2', 90, 'Writing 4-byte aligned archive & APK Signature Scheme v2 block...');
    }
  });
  markStageEnd('signing-v2');

  const outputSha256 = bytesToHex(await sha256Bytes(finalApkBytes));
  const totalMs = Math.round(performance.now() - startedAt);
  report('complete', 100, `Patched & signed APK ready in ${(totalMs / 1000).toFixed(2)}s.`);

  return {
    apkBytes: finalApkBytes,
    outputSha256,
    certSha256: signingKey.certSha256Hex,
    signingKey,
    validation,
    stats: {
      totalMs,
      inputSize: apkBytes.length,
      outputSize: finalApkBytes.length,
      totalEntries: signables.length + 3, // + MANIFEST.MF, CERT.SF, CERT.RSA
      rawCopiedEntries,
      nativeLibsInjected,
      minSdkVersion: 21,
      targetSdkVersion: 34,
    },
    stageTimingsMs,
  };
}
