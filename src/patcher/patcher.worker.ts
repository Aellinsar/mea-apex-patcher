import { patchApk } from './patchApk';
import type {
  PatchPackManifest,
  WorkerRequestMessage,
  WorkerResponseMessage,
} from './types';

function post(msg: WorkerResponseMessage, transfer?: Transferable[]) {
  self.postMessage(msg, transfer ? { transfer } : undefined);
}

async function readSelectedApkBuffer(file: File | Blob): Promise<ArrayBuffer> {
  try {
    return await file.arrayBuffer();
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Could not read the selected APK file (${detail}). Tap the file box to select your APK again and retry.`,
    );
  }
}

self.onmessage = async (event: MessageEvent<WorkerRequestMessage>) => {
  const payload = event.data;
  if (!payload || payload.type !== 'patch') return;

  const startedAt = performance.now();
  const elapsed = () => Math.round(performance.now() - startedAt);

  try {
    post({
      type: 'progress',
      event: {
        stage: 'validating',
        progress: 3,
        message: 'Reading selected APK and checking 64-bit runtime pack...',
        elapsedMs: elapsed(),
      },
    });

    const [apkBuffer, manifestResp] = await Promise.all([
      readSelectedApkBuffer(payload.file),
      fetch(payload.patchPackManifestUrl, { cache: 'no-cache' }),
    ]);

    if (!manifestResp.ok) {
      throw new Error(`Failed to fetch patch-pack manifest (${manifestResp.status}).`);
    }

    const patchPackManifest = (await manifestResp.json()) as PatchPackManifest;
    const packCacheTag = `${patchPackManifest.totalCompressedBytes}-${
      patchPackManifest.entries[0]?.sha256Hex.slice(0, 10) ?? patchPackManifest.generatedAt
    }`;
    const packUrl = new URL(payload.patchPackUrl, self.location.href);
    packUrl.searchParams.set('v', packCacheTag);

    const packMiB = (patchPackManifest.totalCompressedBytes / (1024 * 1024)).toFixed(1);
    post({
      type: 'progress',
      event: {
        stage: 'validating',
        progress: 5,
        message: `Downloading ${packMiB} MiB 64-bit runtime pack...`,
        elapsedMs: elapsed(),
      },
    });

    const packResp = await fetch(packUrl.href);
    if (!packResp.ok) {
      throw new Error(`Failed to fetch arm64 patch-pack binary (${packResp.status}).`);
    }

    const patchPackBin = new Uint8Array(await packResp.arrayBuffer());
    const apkBytes = new Uint8Array(apkBuffer);
    const prepOffsetMs = elapsed();

    const result = await patchApk({
      apkBytes,
      patchPackManifest,
      patchPackBin,
      signingKey: payload.signingKey ?? null,
      onProgress: (ev) =>
        post({
          type: 'progress',
          event: {
            ...ev,
            progress: Math.max(6, ev.progress),
            elapsedMs: prepOffsetMs + ev.elapsedMs,
          },
        }),
    });

    post({ type: 'complete', result }, [result.apkBytes.buffer]);
  } catch (err) {
    post({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
