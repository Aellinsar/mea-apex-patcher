import { makeAutoObservable, runInAction } from 'mobx';
import { generateSigningKey, validateSigningKeyMaterial } from '../patcher/apkSigner';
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

export type PatcherStatus = 'idle' | 'validating' | 'ready' | 'patching' | 'done' | 'error';

export class PatcherStore {
  status: PatcherStatus = 'idle';
  selectedFile: File | null = null;
  validation: ApkValidationResult | null = null;

  signingKey: SigningKeyMaterial | null = null;
  signingKeyBusy = false;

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

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
    void this.initSigningKey();
  }

  setProvenanceModalOpen(open: boolean) {
    this.isProvenanceModalOpen = open;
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
            this.signingKey = parsed;
          });
          return;
        }
      }
    } catch {
      // Regenerate below
    }
    await this.rotateSigningKey();
  }

  async rotateSigningKey() {
    if (this.signingKeyBusy || this.status === 'patching') return;
    this.signingKeyBusy = true;
    try {
      const next = await generateSigningKey('MEA APEX Patcher');
      runInAction(() => {
        this.signingKey = next;
        this.signingKeyBusy = false;
      });
      try {
        window.localStorage.setItem(SIGNING_KEY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Private browsing or quota full
      }
    } catch (err) {
      runInAction(() => {
        this.signingKeyBusy = false;
        this.errorMessage = `Failed to initialize WebCrypto signing key: ${err instanceof Error ? err.message : String(err)}`;
      });
    }
  }

  private revokeDownloadUrl() {
    if (this.downloadUrl) {
      URL.revokeObjectURL(this.downloadUrl);
      this.downloadUrl = null;
    }
  }

  private terminateWorker() {
    if (this.activeWorker) {
      this.activeWorker.terminate();
      this.activeWorker = null;
    }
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
    this.progressMessage = 'Inspecting selected APK archive...';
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
          this.progressMessage = 'Stock APK verified and ready to patch.';
        } else {
          this.status = 'error';
          this.errorMessage = validation.errors[0] || 'Selected file is not a valid stock v1.18.1 APK.';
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
    this.progressMessage = 'Starting isolated Web Worker...';
    this.elapsedMs = 0;

    if (!this.signingKey) {
      await this.rotateSigningKey();
    }

    const { manifestUrl, packUrl } = resolvePatchPackUrls();

    const worker = new Worker(new URL('../patcher/patcher.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.activeWorker = worker;

    worker.onmessage = (ev: MessageEvent<WorkerResponseMessage>) => {
      const msg = ev.data;
      if (!msg) return;

      if (msg.type === 'progress') {
        runInAction(() => {
          this.currentStage = msg.event.stage;
          this.progressPercent = msg.event.progress;
          this.progressMessage = msg.event.message;
          this.elapsedMs = msg.event.elapsedMs;
          const last = this.stageLogs[this.stageLogs.length - 1];
          if (!last || last.stage !== msg.event.stage || last.message !== msg.event.message) {
            this.stageLogs.push(msg.event);
          }
        });
      } else if (msg.type === 'complete') {
        const blob = new Blob([msg.result.apkBytes as BlobPart], {
          type: 'application/vnd.android.package-archive',
        });
        const objectUrl = URL.createObjectURL(blob);
        runInAction(() => {
          this.patchResult = msg.result;
          this.signingKey = msg.result.signingKey;
          this.downloadUrl = objectUrl;
          this.currentStage = 'complete';
          this.progressPercent = 100;
          this.elapsedMs = msg.result.stats.totalMs;
          this.status = 'done';
          this.progressMessage = `Completed in ${(msg.result.stats.totalMs / 1000).toFixed(2)}s`;
        });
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
        this.errorMessage = err.message || 'Patcher Web Worker encountered an unexpected error.';
      });
      this.terminateWorker();
    };

    const request: WorkerRequestMessage = {
      type: 'patch',
      file: this.selectedFile,
      patchPackManifestUrl: manifestUrl,
      patchPackUrl: packUrl,
      signingKey: this.signingKey,
    };
    worker.postMessage(request);
  }

  get outputFilename(): string {
    return 'MassEffect_APEX_HQ_1.18.1_arm64_patched.apk';
  }
}

export const patcherStore = new PatcherStore();
