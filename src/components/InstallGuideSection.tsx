import { STOCK_V1_18_1_HASHES } from '../patcher/apkValidator';

export function InstallGuideSection() {
  return (
    <section className="glass-panel rounded-xl p-5 sm:p-6">
      <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
        How to Install on Android
      </h2>
      <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--text-muted)]">
        <li>
          <span className="text-[var(--text-silver)]">Open the downloaded APK</span> on your phone or tablet (allow
          installing from your browser if Android asks). If you still have the old Play Store app or a copy signed with
          a different key installed, uninstall that first.
        </li>
        <li>
          <span className="text-[var(--text-silver)]">Google Play Protect prompt:</span> Since the APK is signed locally
          in your browser instead of by EA, Play Protect may warn <em>&quot;Unrecognized app developer.&quot;</em> Tap{' '}
          <strong className="font-medium text-[var(--text-silver)]">More details {'->'} Install anyway</strong>.
        </li>
        <li>
          <span className="text-[var(--text-silver)]">Updating later:</span> Your local signing key is saved in this
          browser automatically, so if you patch a newer update here later, it installs right over your app without
          logging you out. (Original Play Store v1.18.1 SHA-256:{' '}
          <code className="break-all text-[var(--text-silver)]">{STOCK_V1_18_1_HASHES.apkSha256}</code>)
        </li>
      </ol>
    </section>
  );
}
