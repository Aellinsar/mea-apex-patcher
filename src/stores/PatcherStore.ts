import { makeAutoObservable, observable, runInAction } from 'mobx';
import {
  generateSigningKey,
  validateSigningKeyMaterial,
  verifySigningKeyMaterial,
} from '../patcher/apkSigner';
import { validateInputApk } from '../patcher/apkValidator';
import type {
  ApkValidationResult,
  PatchApkResult,
  PatchProgressEvent,
  PatchStage,
  SigningKeyMaterial,
  WorkerRequestMessage,
  WorkerResponseMessage,
} from '../patcher/types';

const SIGNING_KEY_STORAGE_KEY = 'mea_patcher_signing_key_v1';

export function resolvePatchPackUrls(locationHref?: string): {
  manifestUrl: string;
  packUrl: string;
} {
  const rawHref =
    locationHref ?? (typeof window !== 'undefined' ? window.location.href : 'http://localhost/');
  const base = new URL(rawHref);
  base.search = '';
  base.hash = '';

  if (!base.pathname.endsWith('/')) {
    const lastSegment = base.pathname.slice(base.pathname.lastIndexOf('/') + 1);
    if (/\.html?$/i.test(lastSegment)) {
      base.pathname = base.pathname.slice(0, base.pathname.lastIndexOf('/') + 1);
    } else {
      base.pathname = `${base.pathname}/`;
    }
  }

  return {
    manifestUrl: new URL('patch-pack/manifest.json', base).href,
    packUrl: new URL('patch-pack/arm64-pack.bin', base).href,
  };
}

export function cloneSigningKeyMaterial(
  key: SigningKeyMaterial | null | undefined,
): SigningKeyMaterial | null {
  if (!key) return null;
  return {
    version: key.version,
    commonName: key.commonName,
    serialHex: key.serialHex,
    notBefore: key.notBefore,
    notAfter: key.notAfter,
    pkcs8Base64: key.pkcs8Base64,
    spkiBase64: key.spkiBase64,
    certDerBase64: key.certDerBase64,
    certSha256Hex: key.certSha256Hex,
    spkiSha256Hex: key.spkiSha256Hex,
  };
}

export type PatcherStatus = 'idle' | 'validating' | 'ready' | 'patching' | 'done' | 'error';

export class PatcherStore {
  status: PatcherStatus = 'idle';
  selectedFile: File | null = null;
  validation: ApkValidationResult | null = null;

  signingKey: SigningKeyMaterial | null = null;
  signingKeyBusy = false;
  keyNotice: string | null = null;

  currentStage: PatchStage | null = null;
  progressPercent = 0;
  progressMessage = '';
  elapsedMs = 0;
  stageLogs: PatchProgressEvent[] = [];

  patchResult: PatchApkResult | null = null;
  downloadUrl: string | null = null;
  errorMessage: string | null = null;

  isProvenanceModalOpen = false;
  copiedField: string | null = null;

  private activeWorker: Worker | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;
  private keyNoticeTimer: ReturnType<typeof setTimeout> | null = null;
  private elapsedTimer: ReturnType<typeof setInterval> | null = null;
  private patchStartedAtMs = 0;

  constructor() {
    makeAutoObservable<
      PatcherStore,
      'activeWorker' | 'copiedTimer' | 'keyNoticeTimer' | 'elapsedTimer' | 'patchStartedAtMs'
    >(
      this,
      {
        selectedFile: observable.ref,
        validation: observable.ref,
        signingKey: observable.ref,
        patchResult: observable.ref,
        activeWorker: false,
        copiedTimer: false,
        keyNoticeTimer: false,
        elapsedTimer: false,
        patchStartedAtMs: false,
      },
      { autoBind: true },
    );
    void this.initSigningKey();
  }

  setProvenanceModalOpen(open: boolean) {
    this.isProvenanceModalOpen = open;
  }

  private flashKeyNotice(msg: string) {
    this.keyNotice = msg;
    if (this.keyNoticeTimer) clearTimeout(this.keyNoticeTimer);
    this.keyNoticeTimer = setTimeout(() => {
      runInAction(() => {
        if (this.keyNotice === msg) this.keyNotice = null;
      });
    }, 3200);
  }

  private persistSigningKeyToStorage(key: SigningKeyMaterial | null) {
    if (!key || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(SIGNING_KEY_STORAGE_KEY, JSON.stringify(key));
    } catch {
      // Private browsing or storage disabled
    }
  }

  async copyText(fieldKey: string, value: string) {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(value);
      runInAction(() => {
        this.copiedField = fieldKey;
      });
      if (this.copiedTimer) clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => {
        runInAction(() => {
          if (this.copiedField === fieldKey) this.copiedField = null;
        });
      }, 1800);
    } catch {
      // Clipboard may be unavailable inside non-secure contexts
    }
  }

  async initSigningKey() {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(SIGNING_KEY_STORAGE_KEY);
      if (raw) {
        const parsed = validateSigningKeyMaterial(JSON.parse(raw));
        if (parsed) {
          runInAction(() => {
            this.signingKey = cloneSigningKeyMaterial(parsed);
          });
          return;
        }
      }
    } catch {
      // Regenerate below
    }
    await this.rotateSigningKey();
  }

  async rotateSigningKey(announce = false) {
    if (this.signingKeyBusy || this.status === 'patching') return;
    this.signingKeyBusy = true;
    try {
      const next = cloneSigningKeyMaterial(await generateSigningKey('MEA APEX Patcher'));
      runInAction(() => {
        this.signingKey = next;
        this.signingKeyBusy = false;
        if (announce && next) {
          this.flashKeyNotice(`Generated new key (${next.certSha256Hex.slice(0, 8)}...)`);
        }
      });
      this.persistSigningKeyToStorage(next);
    } catch (err) {
      runInAction(() => {
        this.signingKeyBusy = false;
        this.errorMessage = `Failed to initialize WebCrypto signing key: ${err instanceof Error ? err.message : String(err)}`;
      });
    }
  }

  serializeSigningKeyJson(): string {
    const plain = cloneSigningKeyMaterial(this.signingKey);
    if (!plain) {
      throw new Error('Signing key is not initialized yet.');
    }
    return `${JSON.stringify(plain, null, 2)}\n`;
  }

  get signingKeyFilename(): string {
    const prefix = this.signingKey ? this.signingKey.certSha256Hex.slice(0, 8) : 'local';
    return `apex-hq-signing-key-${prefix}.json`;
  }

  downloadSigningKey() {
    if (!this.signingKey || typeof document === 'undefined') return;
    const json = this.serializeSigningKeyJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.signingKeyFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.flashKeyNotice(`Saved ${this.signingKeyFilename}`);
  }

  async importSigningKeyJsonText(jsonText: string): Promise<SigningKeyMaterial> {
    let raw: unknown;
    try {
      raw = JSON.parse(jsonText);
    } catch {
      throw new Error('Selected key file is not valid JSON.');
    }
    const verified = cloneSigningKeyMaterial(await verifySigningKeyMaterial(raw))!;
    runInAction(() => {
      this.signingKey = verified;
      this.errorMessage = null;
      this.flashKeyNotice(`Loaded key ${verified.certSha256Hex.slice(0, 8)}...`);
    });
    this.persistSigningKeyToStorage(verified);
    return verified;
  }

  async importSigningKeyFile(file: File | null) {
    if (!file || this.signingKeyBusy || this.status === 'patching') return;
    this.signingKeyBusy = true;
    try {
      const text = await file.text();
      await this.importSigningKeyJsonText(text);
    } catch (err) {
      runInAction(() => {
        this.errorMessage =
          err instanceof Error ? err.message : 'Unable to load signing key file.';
      });
    } finally {
      runInAction(() => {
        this.signingKeyBusy = false;
      });
    }
  }

  private startElapsedTimer() {
    this.stopElapsedTimer();
    this.patchStartedAtMs = performance.now();
    this.elapsedTimer = setInterval(() => {
      runInAction(() => {
        if (this.status !== 'patching') return;
        const wallMs = Math.round(performance.now() - this.patchStartedAtMs);
        if (wallMs > this.elapsedMs) {
          this.elapsedMs = wallMs;
        }
      });
    }, 100);
  }

  private stopElapsedTimer() {
    if (this.elapsedTimer) {
      clearInterval(this.elapsedTimer);
      this.elapsedTimer = null;
    }
  }

  private revokeDownloadUrl() {
    if (this.downloadUrl) {
      URL.revokeObjectURL(this.downloadUrl);
      this.downloadUrl = null;
    }
  }

  private terminateWorker() {
    this.stopElapsedTimer();
    if (this.activeWorker) {
      this.activeWorker.terminate();
      this.activeWorker = null;
    }
  }

  createWorkerRequest(manifestUrl: string, packUrl: string): WorkerRequestMessage {
    if (!this.selectedFile) {
      throw new Error('No APK file selected.');
    }
    return {
      type: 'patch',
      file: this.selectedFile,
      patchPackManifestUrl: manifestUrl,
      patchPackUrl: packUrl,
      signingKey: cloneSigningKeyMaterial(this.signingKey),
    };
  }

  reset() {
    this.terminateWorker();
    this.revokeDownloadUrl();
    this.status = 'idle';
    this.selectedFile = null;
    this.validation = null;
    this.currentStage = null;
    this.progressPercent = 0;
    this.progressMessage = '';
    this.elapsedMs = 0;
    this.stageLogs = [];
    this.patchResult = null;
    this.errorMessage = null;
  }

  async selectFile(file: File | null) {
    if (!file) return;
    this.terminateWorker();
    this.revokeDownloadUrl();

    this.selectedFile = file;
    this.validation = null;
    this.patchResult = null;
    this.errorMessage = null;
    this.stageLogs = [];
    this.progressPercent = 0;
    this.currentStage = 'validating';
    this.progressMessage = 'Checking selected APK...';
    this.status = 'validating';

    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const { validation } = await validateInputApk(buf);
      runInAction(() => {
        if (this.selectedFile !== file) return;
        this.validation = validation;
        this.currentStage = null;
        if (validation.valid) {
          this.status = 'ready';
          this.progressMessage = 'Original v1.18.1 APK verified and ready to patch.';
        } else {
          this.status = 'error';
          this.errorMessage =
            validation.errors[0] || 'Selected file is not a valid APEX HQ v1.18.1 APK.';
        }
      });
    } catch (err) {
      runInAction(() => {
        if (this.selectedFile !== file) return;
        this.status = 'error';
        this.currentStage = null;
        this.errorMessage = err instanceof Error ? err.message : 'Unable to read selected file.';
      });
    }
  }

  async startPatching() {
    if (!this.selectedFile || !this.validation?.valid || this.status === 'patching') return;

    this.terminateWorker();
    this.revokeDownloadUrl();

    this.status = 'patching';
    this.errorMessage = null;
    this.patchResult = null;
    this.stageLogs = [];
    this.progressPercent = 2;
    this.currentStage = 'validating';
    this.progressMessage = 'Starting patcher worker...';
    this.elapsedMs = 0;
    this.startElapsedTimer();

    if (!this.signingKey) {
      await this.rotateSigningKey();
    }

    const { manifestUrl, packUrl } = resolvePatchPackUrls();

    try {
      const worker = new Worker(new URL('../patcher/patcher.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.activeWorker = worker;

      worker.onmessage = (ev: MessageEvent<WorkerResponseMessage>) => {
        const msg = ev.data;
        if (!msg) return;

        if (msg.type === 'progress') {
          const wallMs = Math.round(performance.now() - this.patchStartedAtMs);
          runInAction(() => {
            this.currentStage = msg.event.stage;
            this.progressPercent = msg.event.progress;
            this.progressMessage = msg.event.message;
            this.elapsedMs = Math.max(this.elapsedMs, msg.event.elapsedMs, wallMs);
            const last = this.stageLogs[this.stageLogs.length - 1];
            if (!last || last.stage !== msg.event.stage || last.message !== msg.event.message) {
              this.stageLogs.push(msg.event);
            }
          });
        } else if (msg.type === 'complete') {
          const totalWallMs = Math.max(
            msg.result.stats.totalMs,
            Math.round(performance.now() - this.patchStartedAtMs),
          );
          const blob = new Blob([msg.result.apkBytes as BlobPart], {
            type: 'application/vnd.android.package-archive',
          });
          const objectUrl = URL.createObjectURL(blob);
          runInAction(() => {
            this.patchResult = msg.result;
            this.signingKey = cloneSigningKeyMaterial(msg.result.signingKey);
            this.downloadUrl = objectUrl;
            this.currentStage = 'complete';
            this.progressPercent = 100;
            this.elapsedMs = totalWallMs;
            this.status = 'done';
            this.progressMessage = `Completed in ${(totalWallMs / 1000).toFixed(2)}s`;
          });
          this.persistSigningKeyToStorage(this.signingKey);
          this.terminateWorker();
        } else if (msg.type === 'error') {
          runInAction(() => {
            this.status = 'error';
            this.errorMessage = msg.message;
          });
          this.terminateWorker();
        }
      };

      worker.onerror = (err) => {
        runInAction(() => {
          this.status = 'error';
          this.errorMessage =
            err.message || 'Patcher Web Worker encountered an unexpected runtime error.';
        });
        this.terminateWorker();
      };

      worker.onmessageerror = () => {
        runInAction(() => {
          this.status = 'error';
          this.errorMessage = 'Failed to transfer APK data with the patcher Web Worker.';
        });
        this.terminateWorker();
      };

      const request = this.createWorkerRequest(manifestUrl, packUrl);
      worker.postMessage(request);
    } catch (err) {
      runInAction(() => {
        this.status = 'error';
        this.errorMessage =
          err instanceof Error
            ? `Failed to start patcher worker: ${err.message}`
            : 'Failed to start patcher worker.';
      });
      this.terminateWorker();
    }
  }

  get outputFilename(): string {
    return 'MassEffect_APEX_HQ_1.18.1_arm64_patched.apk';
  }
}

export const patcherStore = new PatcherStore();
