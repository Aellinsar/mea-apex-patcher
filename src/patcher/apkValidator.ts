import { bytesToHex, sha256Bytes } from './apkSigner';
import { validateBundleTargets } from './bundlePatcher';
import { readManifestSummary } from './manifestPatcher';
import type { ApkValidationResult } from './types';
import { inflateEntry, parseZip, type ZipEntry } from './zipCodec';

export const EXPECTED_PACKAGE_NAME = 'com.ea.gp.masseffectandromedacompanion';
export const EXPECTED_VERSION_CODE = 11801;

export const STOCK_V1_18_1_HASHES = {
  apkSha256: '25dcc3748bef1eaea67832b295b5c2748e2f5e3ccbd7cd931e3d29f01147ec51',
  dexSha256: '56c1a891b08794b6d387c5ef247f27b84f9fb494413e1f8f22af19f7f29617fe',
  bundleSha256: '2cf9420c12ba4b7ddea137c0930e040d498c07642300e60ab290022a4d2c8b8d',
} as const;

const UTF8_DECODER = new TextDecoder('utf-8');

export async function validateInputApk(
  apkBytes: Uint8Array,
  parsedEntries?: ZipEntry[],
): Promise<{
  validation: ApkValidationResult;
  entries: ZipEntry[];
  manifestEntry?: ZipEntry;
  dexEntry?: ZipEntry;
  bundleEntry?: ZipEntry;
  manifestBytes?: Uint8Array;
  bundleBytes?: Uint8Array;
  dexBytes?: Uint8Array;
}> {
  const warnings: string[] = [];
  const errors: string[] = [];
  const inputSha256 = bytesToHex(await sha256Bytes(apkBytes));

  let entries: ZipEntry[] = parsedEntries ?? [];
  if (!parsedEntries) {
    try {
      entries = parseZip(apkBytes);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Unable to parse ZIP structure.');
      return {
        validation: {
          valid: false,
          packageName: '',
          versionCode: 0,
          versionName: '',
          originalAbiList: [],
          isExactStockMatch: false,
          warnings,
          errors,
          entryCount: 0,
          inputSha256,
          fileSizeBytes: apkBytes.length,
        },
        entries: [],
      };
    }
  }

  const abiSet = new Set<string>();
  let manifestEntry: ZipEntry | undefined;
  let dexEntry: ZipEntry | undefined;
  let bundleEntry: ZipEntry | undefined;
  let arscEntry: ZipEntry | undefined;
  let hasClasses2 = false;
  let hasArm64Rn = false;

  for (const e of entries) {
    if (e.name === 'AndroidManifest.xml') manifestEntry = e;
    else if (e.name === 'classes.dex') dexEntry = e;
    else if (e.name === 'classes2.dex') hasClasses2 = true;
    else if (e.name === 'assets/index.android.bundle') bundleEntry = e;
    else if (e.name === 'resources.arsc') arscEntry = e;
    else if (e.name.startsWith('lib/')) {
      const seg = e.name.split('/')[1];
      if (seg) abiSet.add(seg);
      if (e.name === 'lib/arm64-v8a/libreactnativejnifb.so') hasArm64Rn = true;
    }
  }

  const originalAbiList = Array.from(abiSet).sort();

  if (hasClasses2 || hasArm64Rn) {
    errors.push(
      'This APK already appears to be patched for arm64-v8a. Please select an untouched stock v1.18.1 APK.',
    );
  }
  if (!manifestEntry) errors.push('Missing AndroidManifest.xml.');
  if (!dexEntry) errors.push('Missing classes.dex.');
  if (!bundleEntry) errors.push('Missing assets/index.android.bundle.');
  if (!arscEntry) errors.push('Missing resources.arsc.');

  let packageName = '';
  let versionCode = 0;
  let versionName = '';
  let manifestBytes: Uint8Array | undefined;
  let bundleBytes: Uint8Array | undefined;
  let dexBytes: Uint8Array | undefined;

  if (manifestEntry) {
    try {
      manifestBytes = inflateEntry(manifestEntry);
      const summary = readManifestSummary(manifestBytes);
      packageName = summary.packageName;
      versionCode = summary.versionCode;
      versionName = summary.versionName;
      if (packageName !== EXPECTED_PACKAGE_NAME) {
        errors.push(`Unexpected package "${packageName || '(unknown)'}". Expected "${EXPECTED_PACKAGE_NAME}".`);
      }
      if (versionCode !== EXPECTED_VERSION_CODE) {
        errors.push(`Unsupported versionCode ${versionCode}. Only APEX HQ v1.18.1 (${EXPECTED_VERSION_CODE}) is supported.`);
      }
    } catch (err) {
      errors.push(`Failed to inspect AndroidManifest.xml: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  let dexMatch = false;
  let bundleMatch = false;

  if (dexEntry && errors.length === 0) {
    dexBytes = inflateEntry(dexEntry);
    const dexSha = bytesToHex(await sha256Bytes(dexBytes));
    dexMatch = dexSha === STOCK_V1_18_1_HASHES.dexSha256;
    if (!dexMatch) {
      warnings.push(
        `classes.dex hash (${dexSha.slice(0, 12)}...) differs from Play Store v1.18.1 baseline; proceeding via overlay DEX layering.`,
      );
    }
  }

  if (bundleEntry && errors.length === 0) {
    bundleBytes = inflateEntry(bundleEntry);
    const bundleSha = bytesToHex(await sha256Bytes(bundleBytes));
    bundleMatch = bundleSha === STOCK_V1_18_1_HASHES.bundleSha256;
    const bundleText = UTF8_DECODER.decode(bundleBytes);
    const targetCheck = validateBundleTargets(bundleText);
    if (!targetCheck.valid) {
      errors.push(targetCheck.reason ?? 'assets/index.android.bundle does not match APEX HQ v1.18.1 targets.');
    } else if (!bundleMatch) {
      warnings.push(`assets/index.android.bundle hash (${bundleSha.slice(0, 12)}...) differs from baseline, but bundle patch targets matched.`);
    }
  }

  const isExactStockMatch =
    inputSha256 === STOCK_V1_18_1_HASHES.apkSha256 && dexMatch && bundleMatch;

  return {
    validation: {
      valid: errors.length === 0,
      packageName,
      versionCode,
      versionName,
      originalAbiList,
      isExactStockMatch,
      warnings,
      errors,
      entryCount: entries.length,
      inputSha256,
      fileSizeBytes: apkBytes.length,
    },
    entries,
    manifestEntry,
    dexEntry,
    bundleEntry,
    manifestBytes,
    bundleBytes,
    dexBytes,
  };
}
