import { useState } from 'react';
import { HeaderBar } from './components/HeaderBar';
import { InstallGuideSection } from './components/InstallGuideSection';
import { PatchFeatureCards, PatchHeroIntro } from './components/PatchOverviewPanel';
import { PatchTelemetryPanel } from './components/PatchTelemetryPanel';
import { PatcherDropzoneCard } from './components/PatcherDropzoneCard';
import { TrustAndProvenanceModal } from './components/TrustAndProvenanceModal';

type MobileTab = 'patch' | 'fixes';

export function App() {
  const [mobileTab, setMobileTab] = useState<MobileTab>('patch');

  return (
    <div className="remnant-vault-bg min-h-screen flex flex-col">
      <HeaderBar />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-8">
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:gap-x-7 lg:gap-y-4">
          <div className="lg:col-span-6 lg:col-start-1 lg:row-start-1">
            <PatchHeroIntro />

            {/* Mobile/tablet (< lg) view switcher */}
            <div
              role="tablist"
              aria-label="Mobile view"
              className="metal-well mt-4 grid grid-cols-2 gap-1 rounded-lg p-1 lg:hidden"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'patch'}
                onClick={() => setMobileTab('patch')}
                className={`rounded-md py-2 text-xs font-medium transition cursor-pointer ${
                  mobileTab === 'patch'
                    ? 'bg-[#151e29] text-[var(--text-primary)] shadow-sm border border-sky-400/25'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                Patcher
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'fixes'}
                onClick={() => setMobileTab('fixes')}
                className={`rounded-md py-2 text-xs font-medium transition cursor-pointer ${
                  mobileTab === 'fixes'
                    ? 'bg-[#151e29] text-[var(--text-primary)] shadow-sm border border-sky-400/25'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                What It Fixes
              </button>
            </div>
          </div>

          <div
            className={`${
              mobileTab === 'patch' ? 'block' : 'hidden'
            } space-y-4 sm:space-y-5 lg:block lg:col-span-6 lg:col-start-7 lg:row-span-2 lg:row-start-1`}
          >
            <PatcherDropzoneCard />
            <PatchTelemetryPanel />
            <InstallGuideSection />
          </div>

          <div
            className={`${
              mobileTab === 'fixes' ? 'block' : 'hidden'
            } lg:block lg:col-span-6 lg:col-start-1 lg:row-start-2`}
          >
            <PatchFeatureCards />
          </div>
        </div>
      </main>

      <footer className="border-t border-[var(--border-subtle)] py-4 text-center text-xs text-[var(--text-muted)]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-1.5 px-4 sm:flex-row sm:px-6">
          <div>
            Built by{' '}
            <a
              href="https://arwam.com"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-[var(--text-silver)] hover:text-sky-400 hover:underline"
            >
              ARWAM
            </a>{' '}
            ·{' '}
            <a
              href="https://github.com/Aellinsar/mea-apex-patcher"
              target="_blank"
              rel="noreferrer"
              className="text-[var(--text-secondary)] hover:text-sky-400 hover:underline"
            >
              MIT License
            </a>
          </div>
          <div>
            Unofficial fan patcher, not affiliated with Electronic Arts or BioWare.
          </div>
        </div>
      </footer>

      <TrustAndProvenanceModal />
    </div>
  );
}

export default App;
