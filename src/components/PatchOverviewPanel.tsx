import {
  BellRing,
  Check,
  Cpu,
  KeyRound,
  TabletSmartphone,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

interface HeadlineFeature {
  icon: LucideIcon;
  title: string;
  highlight: string;
  detail: string;
}

const HEADLINE_FEATURES: HeadlineFeature[] = [
  {
    icon: Cpu,
    title: 'Installs on Modern 64-Bit Phones & Tablets',
    highlight: 'Runs natively on Android 14-17 (Pixel 7-9+, Galaxy S24+, modern tablets)',
    detail:
      'The 2017 Play Store release was 32-bit only, so newer Android phones and tablets refuse to install it. Adds 64-bit (arm64-v8a) support using 14 open-source runtime libraries so it installs and runs normally.',
  },
  {
    icon: KeyRound,
    title: 'Fixes Broken EA Account Login',
    highlight: 'Gets past the "We\'re experiencing technical difficulties" login wall',
    detail:
      'EA\'s servers reject direct logins from the old 2017 sign-in screen. Routes sign-in through EA Help first so you can log into your EA account and link your Andromeda profile again.',
  },
  {
    icon: BellRing,
    title: 'Restores Strike Team Notifications',
    highlight: 'Get notified when your Strike Teams return from missions',
    detail:
      'EA\'s old 2017 push servers were shut down in 2024, leaving mission alerts completely silent. Schedules local Android notifications on your device when missions finish, and opens Strike Teams when tapped.',
  },
  {
    icon: TabletSmartphone,
    title: 'Full-Screen Tablet Mode & Live Rotation',
    highlight: 'Portrait and landscape on tablets without logging you back in',
    detail:
      'The original app forced a small phone window on tablets. Unlocks full-screen portrait and landscape on tablets, resizing the layout cleanly when you rotate without kicking you back to the loading screen (phones stay portrait).',
  },
];

const ADDITIONAL_FIXES = [
  {
    title: 'Stays Logged In Better',
    detail: 'Refreshes expired EA sessions automatically in the background instead of failing when you open Strike Teams or claim rewards after a break.',
  },
  {
    title: 'Accurate Mission Timers',
    detail: 'Fixes a clock-sync bug in the original app that showed the wrong time left on active Strike Team missions.',
  },
  {
    title: 'Reliable Mission Debriefs',
    detail: 'Fixes a timing bug that could fail mission completion while checking if Andromeda is open on your PC or console.',
  },
  {
    title: 'Android 9-17 Compatibility',
    detail: 'Updates AndroidManifest.xml, notification channels, and background receivers so modern Android versions run without crashing.',
  },
];

export function PatchHeroIntro() {
  return (
    <div className="px-0.5">
      <p className="font-mono text-[11px] font-medium tracking-wider text-sky-400 uppercase">
        v1.18.1 · 64-Bit &amp; Login Fix
      </p>
      <h2 className="font-display mt-1 text-xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-2xl">
        Run APEX HQ on Modern Android
      </h2>
      <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-[13px]">
        BioWare&apos;s 2017{' '}
        <strong className="font-medium text-[var(--text-primary)]">Mass Effect: Andromeda APEX HQ</strong> app was
        pulled from Google Play and no longer installs or logs in on newer Android phones and tablets. Drop in the
        original <code className="text-[var(--text-silver)]">v1.18.1</code> APK to build a working 64-bit copy right in
        your browser. All processing happens locally on your device.
      </p>
    </div>
  );
}

export function PatchFeatureCards() {
  return (
    <div className="space-y-3.5">
      <div className="space-y-2.5">
        {HEADLINE_FEATURES.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="feature-card rounded-xl p-4">
              <div className="flex items-start gap-3.5">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sky-400/20 bg-sky-500/10 text-sky-400">
                  <Icon className="h-4 w-4" />
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </h3>

                  <p className="mt-0.5 text-xs font-medium text-sky-300">
                    {item.highlight}
                  </p>

                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                    {item.detail}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="metal-well rounded-xl p-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-silver)]">
          <Wrench className="h-3.5 w-3.5 text-sky-400/80" />
          <span>Other Bug Fixes Included</span>
        </div>
        <ul className="mt-2.5 space-y-2 text-xs leading-relaxed">
          {ADDITIONAL_FIXES.map((fix) => (
            <li key={fix.title} className="flex items-start gap-2">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400/80" />
              <div>
                <span className="font-medium text-[var(--text-silver)]">{fix.title}:</span>{' '}
                <span className="text-[var(--text-muted)]">{fix.detail}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
