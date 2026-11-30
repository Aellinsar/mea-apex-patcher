import { ExternalLink, X } from 'lucide-react';
import { observer } from 'mobx-react-lite';
import { useEffect, useRef } from 'react';
import { patcherStore } from '../stores/PatcherStore';

const NATIVE_PROVENANCE = [
  { name: 'libreactnativejni.so, libreactnativejnifb.so, libfb.so, libyoga.so', upstream: 'React Native 0.41.2 (BSD-3-Clause)' },
  { name: 'libfolly_json.so', upstream: 'Facebook Folly 2016.09.26.00 (Apache-2.0)' },
  { name: 'libglog.so, libglog_init.so', upstream: 'Google glog 0.3.3 (BSD-3-Clause)' },
  { name: 'libgnustl_shared.so', upstream: 'Android NDK r13b GNU libstdc++ (GPLv3 + GCC Runtime Exception)' },
  { name: 'libjsc.so, libc++_shared.so', upstream: 'jsc-android r241213 (BSD-2-Clause / LGPL-2.1)' },
  { name: 'libimagepipeline.so', upstream: 'Facebook Fresco 0.11.0 (MIT)' },
  { name: 'librsjni.so, libRSSupport.so, libblasV8.so', upstream: 'AOSP RenderScript build-tools 25.0.0 (Apache-2.0)' },
];

export const TrustAndProvenanceModal = observer(function TrustAndProvenanceModal() {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const { isProvenanceModalOpen, setProvenanceModalOpen } = patcherStore;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isProvenanceModalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isProvenanceModalOpen && dialog.open) {
      dialog.close();
    }
  }, [isProvenanceModalOpen]);

  return (
    <dialog
      ref={dialogRef}
      className="mea-modal-dialog"
      onCancel={(e) => {
        e.preventDefault();
        setProvenanceModalOpen(false);
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) setProvenanceModalOpen(false);
      }}
    >
      <div className="glass-panel-elevated relative max-h-[85dvh] overflow-y-auto rounded-xl p-5 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-3.5">
          <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Open-Source Libraries &amp; Licenses
          </h2>
          <button
            type="button"
            onClick={() => setProvenanceModalOpen(false)}
            className="rounded-md p-1 text-[var(--text-muted)] transition hover:bg-white/5 hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs leading-relaxed text-[var(--text-secondary)]">
          <p className="text-[var(--text-muted)]">
            No EA or BioWare APK files, assets, or game bytecode are hosted here. Your stock v1.18.1 APK is patched in
            memory inside a browser Web Worker by placing a 59 KB open-source overlay DEX at{' '}
            <code className="text-[var(--text-silver)]">classes.dex</code>, moving your original DEX untouched to{' '}
            <code className="text-[var(--text-silver)]">classes2.dex</code>, patching JS modules{' '}
            <code className="text-[var(--text-silver)]">0, 45, 72, 74, 2135, 2147, 2159, 2160, 2182, 2184, 2226, 2302, 2466, 2469</code>{' '}
            plus dynamic viewport styles, and adding the 14 <code className="text-[var(--text-silver)]">arm64-v8a</code> libraries below.
          </p>

          <div className="metal-well overflow-hidden rounded-lg">
            <table className="w-full text-left text-[11px]">
              <thead className="border-b border-[var(--border-subtle)] bg-[#10151d] text-[var(--text-silver)]">
                <tr>
                  <th className="px-3 py-2 font-medium">Library</th>
                  <th className="px-3 py-2 font-medium">Upstream &amp; License</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {NATIVE_PROVENANCE.map((row) => (
                  <tr key={row.name}>
                    <td className="px-3 py-2 font-mono text-[var(--text-primary)]">{row.name}</td>
                    <td className="px-3 py-2 text-[var(--text-muted)]">{row.upstream}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-[var(--text-muted)]">
            <span>
              Overlay DEX classes derive from React Native 0.41.2 (<code className="text-[var(--text-silver)]">ReactActivity</code>, WebView),{' '}
              <code className="text-[var(--text-silver)]">react-native-push-notification</code>, and AOSP Support v4.
            </span>
            <a
              href="https://github.com/Aellinsar/mea-apex-patcher/blob/main/THIRD_PARTY_NOTICES.md"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-sky-400 hover:underline"
            >
              <span>THIRD_PARTY_NOTICES.md</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>
    </dialog>
  );
});
