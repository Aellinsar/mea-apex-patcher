import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileArchive,
  FolderOpen,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { observer } from 'mobx-react-lite';
import { useRef, useState } from 'react';
import { STOCK_V1_18_1_HASHES } from '../patcher/apkValidator';
import { patcherStore } from '../stores/PatcherStore';

function formatMiB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

export const PatcherDropzoneCard = observer(function PatcherDropzoneCard() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const keyInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const {
    status,
    selectedFile,
    validation,
    signingKey,
    signingKeyBusy,
    keyNotice,
    errorMessage,
    selectFile,
    startPatching,
    rotateSigningKey,
    downloadSigningKey,
    importSigningKeyFile,
    reset,
  } = patcherStore;

  const isBusy = status === 'validating' || status === 'patching';

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || isBusy) return;
    void selectFile(files[0]);
  };

  return (
    <section className="glass-panel rounded-xl p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Original v1.18.1 APK
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Choose your original APEX HQ v1.18.1 APK file. Everything stays on your device.
          </p>
        </div>

        {(selectedFile || status === 'done') && !isBusy && (
          <button
            type="button"
            onClick={reset}
            className="metal-pill inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-[var(--text-silver)] transition hover:border-slate-500 hover:text-[var(--text-primary)] cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".apk,application/vnd.android.package-archive"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <input
        ref={keyInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          void importSigningKeyFile(f);
          e.target.value = '';
        }}
      />

      <div
        role="button"
        tabIndex={0}
        onClick={() => !isBusy && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !isBusy) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isBusy) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`metal-well flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-7 sm:py-9 text-center transition ${
          isDragging
            ? 'border-sky-400 bg-sky-500/10'
            : 'border-slate-600/50 hover:border-slate-400/70'
        } ${isBusy ? 'pointer-events-none opacity-65' : ''}`}
      >
        {selectedFile ? (
          <FileArchive className="mb-2.5 h-6 w-6 text-sky-400" />
        ) : (
          <Upload className="mb-2.5 h-6 w-6 text-[var(--text-muted)]" />
        )}

        {selectedFile ? (
          <>
            <p className="font-mono text-sm font-medium text-[var(--text-primary)] break-all">
              {selectedFile.name}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {formatMiB(selectedFile.size)} · Tap or drop another file to replace
            </p>
          </>
        ) : (
          <>
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Tap to choose your <code className="text-sky-300">v1.18.1 .apk</code>, or drag and drop it here
            </p>
            <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
              com.ea.gp.masseffectandromedacompanion (11801)
            </p>
          </>
        )}
      </div>

      {validation && (
        <div
          className={`mt-4 rounded-lg border p-3 text-xs ${
            validation.valid
              ? 'border-sky-500/30 bg-sky-500/6 text-[var(--text-primary)]'
              : 'border-rose-500/35 bg-rose-500/10 text-[var(--text-primary)]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-medium">
              {validation.valid ? (
                <CheckCircle2 className="h-4 w-4 text-sky-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-rose-400" />
              )}
              <span>
                {validation.valid
                  ? validation.isExactStockMatch
                    ? 'Original Play Store v1.18.1 APK verified'
                    : 'Compatible v1.18.1 APK'
                  : 'Invalid APK'}
              </span>
            </div>
            {validation.packageName && (
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {validation.versionName || '1.18.1'} ({validation.versionCode})
              </span>
            )}
          </div>

          <div className="mt-2 grid grid-cols-1 gap-2 border-t border-white/8 pt-2 sm:grid-cols-2">
            <div>
              <span className="text-[11px] text-[var(--text-muted)]">ABI: </span>
              <span className="font-mono text-[11px] text-[var(--text-silver)]">
                {(validation.originalAbiList.join(', ') || 'none')} {'->'} arm64-v8a
              </span>
            </div>
            <div className="truncate" title={validation.inputSha256}>
              <span className="text-[11px] text-[var(--text-muted)]">SHA-256: </span>
              <span className="font-mono text-[11px] text-[var(--text-silver)]">
                {validation.inputSha256}
              </span>
            </div>
          </div>

          {!validation.isExactStockMatch && validation.valid && (
            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
              Expected stock SHA-256: <code className="font-mono">{STOCK_V1_18_1_HASHES.apkSha256.slice(0, 16)}...</code>
              {validation.warnings.length > 0 ? ` (${validation.warnings[0]})` : ''}
            </p>
          )}
        </div>
      )}

      {errorMessage && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <div className="min-w-0">
            <span>Signing key: </span>
            <code className="font-mono text-[11px] text-[var(--text-silver)]">
              {signingKey ? `${signingKey.certSha256Hex.slice(0, 12)}...` : 'initializing...'}
            </code>
            {keyNotice && (
              <span className="ml-2 text-[11px] text-sky-400">{keyNotice}</span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!signingKey || signingKeyBusy || isBusy}
              onClick={downloadSigningKey}
              title="Download a .json backup of your signing key so future updates install without uninstalling"
              className="metal-pill inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[var(--text-silver)] transition hover:border-slate-500 hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3 w-3" />
              Save key
            </button>

            <button
              type="button"
              disabled={signingKeyBusy || isBusy}
              onClick={() => keyInputRef.current?.click()}
              title="Load a previously saved .json signing key backup"
              className="metal-pill inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[var(--text-silver)] transition hover:border-slate-500 hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
            >
              <FolderOpen className="h-3 w-3" />
              Load key
            </button>

            <button
              type="button"
              disabled={signingKeyBusy || isBusy}
              onClick={() => void rotateSigningKey(true)}
              title="Generate a fresh signing key (requires uninstalling any previously installed copy first)"
              className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] text-[var(--text-secondary)] transition hover:bg-white/5 hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${signingKeyBusy ? 'animate-spin' : ''}`} />
              New
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={!validation?.valid || isBusy}
          onClick={() => void startPatching()}
          className="btn-remnant inline-flex min-h-10 w-full items-center justify-center rounded-lg px-4 py-2 text-sm font-medium cursor-pointer"
        >
          {status === 'patching' ? 'Patching...' : status === 'done' ? 'Rebuild APK' : 'Patch APK'}
        </button>
      </div>
    </section>
  );
});
