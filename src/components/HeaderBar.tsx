import { Github } from 'lucide-react';
import { patcherStore } from '../stores/PatcherStore';

export function HeaderBar() {
  const { setProvenanceModalOpen } = patcherStore;

  return (
    <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-nav)]">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3 min-w-0">
          <div className="metal-pill flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--accent-primary)]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <polygon points="12,2.5 20,7 20,17 12,21.5 4,17 4,7" strokeLinejoin="round" />
              <path d="M12 6.5L7.5 16h2.2L12 11l2.3 5h2.2L12 6.5z" fill="currentColor" stroke="none" />
              <circle cx="12" cy="18.2" r="1" fill="#22d3ee" stroke="none" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h1 className="font-display text-sm sm:text-base font-semibold tracking-tight text-[var(--text-primary)]">
                Mass Effect: Andromeda APEX HQ Patcher
              </h1>
              <a
                href="https://arwam.com"
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-[var(--text-muted)] transition hover:text-sky-400"
              >
                by ARWAM
              </a>
            </div>
            <p className="truncate text-xs text-[var(--text-muted)]">
              64-bit Android &amp; EA login fix for BioWare&apos;s companion app
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 text-xs">
          <button
            type="button"
            onClick={() => setProvenanceModalOpen(true)}
            className="rounded-md px-2 py-1.5 sm:px-2.5 font-medium text-[var(--text-secondary)] transition hover:bg-white/5 hover:text-[var(--text-primary)] cursor-pointer"
          >
            Licenses
          </button>

          <a
            href="https://github.com/Aellinsar/mea-apex-patcher"
            target="_blank"
            rel="noreferrer"
            aria-label="GitHub repository"
            className="metal-pill inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium text-[var(--text-silver)] transition hover:border-slate-500 hover:text-[var(--text-primary)]"
          >
            <Github className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">GitHub</span>
          </a>
        </div>
      </div>
    </header>
  );
}
