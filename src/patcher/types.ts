export type PatchStage =
  | 'validating'
  | 'manifest'
  | 'bundle'
  | 'natives'
  | 'signing-v1'
  | 'signing-v2'
  | 'complete';

export interface PatchProgressEvent {
  stage: PatchStage;
  progress: number;
  message: string;
  elapsedMs: number;
}

export interface PatchPackEntry {
  apkPath: string;
  offset: number;
  compressedSize: number;
  uncompressedSize: number;
  crc32: number;
  sha256Hex: string;
  sha256Base64: string;
}

export interface PatchPackManifest {
  version: number;
  generatedAt: string;
  overlayDexSize: number;
  totalCompressedBytes: number;
  entries: PatchPackEntry[];
}

export interface ApkValidationResult {
  valid: boolean;
  packageName: string;
  versionCode: number;
  versionName: string;
  originalAbiList: string[];
  isExactStockMatch: boolean;
  warnings: string[];
  errors: string[];
  entryCount: number;
  inputSha256: string;
  fileSizeBytes: number;
}

export interface SigningKeyMaterial {
  version: number;
  commonName: string;
  serialHex: string;
  notBefore: string;
  notAfter: string;
  pkcs8Base64: string;
  spkiBase64: string;
  certDerBase64: string;
  certSha256Hex: string;
  spkiSha256Hex: string;
}

export interface PatchStats {
  totalMs: number;
  inputSize: number;
  outputSize: number;
  totalEntries: number;
  rawCopiedEntries: number;
  nativeLibsInjected: number;
  minSdkVersion: number;
  targetSdkVersion: number;
}

export interface PatchApkResult {
  apkBytes: Uint8Array;
  outputSha256: string;
  certSha256: string;
  signingKey: SigningKeyMaterial;
  validation: ApkValidationResult;
  stats: PatchStats;
  stageTimingsMs: Partial<Record<PatchStage, number>>;
}

export type WorkerRequestMessage =
  | {
      type: 'patch';
      file: File | Blob;
      patchPackUrl: string;
      patchPackManifestUrl: string;
      signingKey?: SigningKeyMaterial | null;
    };

export type WorkerResponseMessage =
  | { type: 'progress'; event: PatchProgressEvent }
  | { type: 'complete'; result: PatchApkResult }
  | { type: 'error'; message: string };
