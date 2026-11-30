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
      'EA\'s servers reject direct logins from the old 2017 sign-in screen. Routes sign-in through EA Help first so you can sign into your EA account and load your Andromeda profile again.',
  },
  {
    icon: BellRing,
    title: 'Restores Strike Team Notifications',
    highlight: 'Get notified when your Strike Teams return from missions',
    detail:
      'The original app relied on retired Google Cloud Messaging (GCM) push alerts and a broken permission prompt, leaving notifications silent. Schedules local Android notifications on your device when missions finish and opens Strike Teams when tapped.',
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
    title: 'Auto-Refreshes Expired Sessions',
    detail:
      'Triggers token refresh on HTTP 401 errors instead of silently failing when you load Strike Teams, debrief missions, or open reward boxes after a break, and shows real server error messages.',
  },
  {
    title: 'Accurate Mission Timers & Resume Sync',
    detail:
      'Fixes inverted device/server clock-offset math on mission countdowns and refreshes Strike Team status automatically when you switch back to the app.',
  },
  {
    title: 'Reliable Mission Debriefs',
    detail:
      'Fixes a state-check typo and waits for the active-game check to finish before resolving completed Strike Team missions.',
  },
  {
    title: 'Android 9-17 Crash, SDK & Play Protect Compatibility',
    detail:
      'Upgrades AndroidManifest.xml to targetSdk 34 (clears Play Protect\'s "built for an older version of Android" block), adds explicit exported flags and URL visibility queries, and stubs retired Google Analytics / Instabug background hooks.',
  },
];

export function PatchOverviewPanel() {
  return (
    <section className="glass-panel rounded-xl p-5 sm:p-6">
      <div>
        <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
          What This Fixes
        </h2>
        <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
          BioWare&apos;s 2017 companion app was delisted from Google Play and no longer installs, signs in, or sends
          mission alerts on modern Android devices.
        </p>
      </div>

      <div className="mt-4 space-y-2.5">
        {HEADLINE_FEATURES.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="feature-card rounded-lg p-3.5 sm:p-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-400/20 bg-sky-500/10 text-sky-400">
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

      <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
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
    </section>
  );
}
