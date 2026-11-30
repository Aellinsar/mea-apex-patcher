import { patchApk } from './patchApk';
import type {
  PatchPackManifest,
  WorkerRequestMessage,
  WorkerResponseMessage,
} from './types';

function post(msg: WorkerResponseMessage, transfer?: Transferable[]) {
  self.postMessage(msg, transfer ? { transfer } : undefined);
}

self.onmessage = async (event: MessageEvent<WorkerRequestMessage>) => {
  const payload = event.data;
  if (!payload || payload.type !== 'patch') return;

  try {
    const [apkBuffer, manifestResp] = await Promise.all([
      payload.file.arrayBuffer(),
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

    const packResp = await fetch(packUrl.href);
    if (!packResp.ok) {
      throw new Error(`Failed to fetch arm64 patch-pack binary (${packResp.status}).`);
    }

    const patchPackBin = new Uint8Array(await packResp.arrayBuffer());
    const apkBytes = new Uint8Array(apkBuffer);

    const result = await patchApk({
      apkBytes,
      patchPackManifest,
      patchPackBin,
      signingKey: payload.signingKey ?? null,
      onProgress: (ev) => post({ type: 'progress', event: ev }),
    });

    post({ type: 'complete', result }, [result.apkBytes.buffer]);
  } catch (err) {
    post({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
