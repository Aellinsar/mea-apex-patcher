import { Check, CheckCircle2, Copy, Download, KeyRound, Loader2 } from 'lucide-react';
import { observer } from 'mobx-react-lite';
import type { PatchStage } from '../patcher/types';
import { patcherStore } from '../stores/PatcherStore';

const STAGES: Array<{ id: PatchStage; label: string }> = [
  { id: 'validating', label: 'Check original v1.18.1 APK' },
  { id: 'manifest', label: 'Update AndroidManifest.xml for Android 14-17 & tablets' },
  { id: 'bundle', label: 'Apply EA login, notification & Strike Team fixes' },
  { id: 'natives', label: 'Add 64-bit (arm64-v8a) runtime libraries' },
  { id: 'signing-v1', label: 'Sign APK (v1 JAR signature)' },
  { id: 'signing-v2', label: 'Align archive & sign APK (v2 signature)' },
];

export const PatchTelemetryPanel = observer(function PatchTelemetryPanel() {
  const {
    status,
    currentStage,
    progressPercent,
    progressMessage,
    elapsedMs,
    patchResult,
    downloadUrl,
    outputFilename,
    copiedField,
    copyText,
    downloadSigningKey,
  } = patcherStore;

  const currentIdx = currentStage ? STAGES.findIndex((s) => s.id === currentStage) : -1;

  return (
    <section className="glass-panel rounded-xl p-5 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
          Build Steps
        </h2>
        {(status === 'patching' || status === 'done') && (
          <span className="font-mono text-xs text-[var(--text-muted)]">
            {(elapsedMs / 1000).toFixed(2)}s
          </span>
        )}
      </div>

      {status === 'patching' && (
        <div className="metal-well mb-4 h-1.5 w-full overflow-hidden rounded-full">
          <div
            className="h-full rounded-full bg-sky-400 transition-all duration-150"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      )}

      <ol className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
        {STAGES.map((stage, idx) => {
          const isDone =
            status === 'done' ||
            currentStage === 'complete' ||
            (currentIdx > idx && status === 'patching');
          const isActive = status === 'patching' && currentStage === stage.id;
          const timing = patchResult?.stageTimingsMs[stage.id];

          return (
            <li
              key={stage.id}
              className="flex items-center justify-between gap-3 py-2.5 text-xs"
            >
              <div className="flex items-center gap-2.5">
                {isDone ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                ) : isActive ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />
                ) : (
                  <span className="mx-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-600" />
                )}
                <span
                  className={
                    isActive || isDone ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                  }
                >
                  {stage.label}
                </span>
              </div>
              {timing !== undefined && (
                <span className="font-mono text-[11px] text-[var(--text-muted)]">{timing}ms</span>
              )}
            </li>
          );
        })}
      </ol>

      {progressMessage && status !== 'idle' && (
        <p className="mt-3 text-xs text-[var(--text-muted)]">
          {progressMessage}
        </p>
      )}

      {patchResult && downloadUrl && (
        <div className="mt-4 space-y-2.5 pt-1">
          <a
            href={downloadUrl}
            download={outputFilename}
            className="btn-remnant inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium"
          >
            <Download className="h-4 w-4" />
            Download Patched APK ({(patchResult.stats.outputSize / (1024 * 1024)).toFixed(1)} MiB)
          </a>

          <button
            type="button"
            onClick={downloadSigningKey}
            className="metal-pill inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-medium text-[var(--text-silver)] transition hover:border-sky-400/40 hover:text-[var(--text-primary)] cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5 text-sky-400" />
            Save Signing Key Backup (.json)
          </button>
          <p className="px-0.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
            Save your key file alongside the APK. Browser storage is temporary, and loading this key later lets future
            updates install over your app without uninstalling or logging back into EA.
          </p>

          <div className="metal-well divide-y divide-[var(--border-subtle)] rounded-lg text-xs">
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <div className="text-[11px] text-[var(--text-muted)]">Output SHA-256</div>
                <div className="truncate font-mono text-[11px] text-[var(--text-silver)]">
                  {patchResult.outputSha256}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyText('apkSha', patchResult.outputSha256)}
                className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--text-primary)] cursor-pointer"
              >
                {copiedField === 'apkSha' ? <Check className="h-3 w-3 text-sky-400" /> : <Copy className="h-3 w-3" />}
                <span>{copiedField === 'apkSha' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <div className="text-[11px] text-[var(--text-muted)]">Signing Cert SHA-256</div>
                <div className="truncate font-mono text-[11px] text-[var(--text-silver)]">
                  {patchResult.certSha256}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyText('certSha', patchResult.certSha256)}
                className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--text-primary)] cursor-pointer"
              >
                {copiedField === 'certSha' ? <Check className="h-3 w-3 text-sky-400" /> : <Copy className="h-3 w-3" />}
                <span>{copiedField === 'certSha' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
});
