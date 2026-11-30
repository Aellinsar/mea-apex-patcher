import { STOCK_V1_18_1_HASHES } from '../patcher/apkValidator';

export function InstallGuideSection() {
  return (
    <section className="glass-panel rounded-xl p-5 sm:p-6">
      <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
        How to Install on Android
      </h2>
      <ol className="mt-2.5 list-decimal space-y-2 pl-4 text-xs leading-relaxed text-[var(--text-muted)]">
        <li>
          <span className="text-[var(--text-silver)]">Uninstall any older copy first:</span> If you already have the old
          Play Store app or a build signed with a different key installed, uninstall it before opening the patched APK
          (on phones with Private Space or a Work Profile, check{' '}
          <strong className="font-medium text-[var(--text-silver)]">
            Settings {'->'} Apps {'->'} APEX HQ {'->'} ⋮ {'->'} Uninstall for all users
          </strong>
          ).
        </li>
        <li>
          <span className="text-[var(--text-silver)]">Google Play Protect prompt:</span> Since the APK is signed locally
          in your browser instead of by EA, Play Protect may warn <em>&quot;Unrecognized app developer.&quot;</em> Tap{' '}
          <strong className="font-medium text-[var(--text-silver)]">More details {'->'} Install anyway</strong>.
          (Accounts enrolled in Google Advanced Protection block file-manager sideloading and require{' '}
          <code className="text-[var(--text-silver)]">adb install -r</code>.)
        </li>
        <li>
          <span className="text-[var(--text-silver)]">Save your signing key backup:</span> Tap{' '}
          <strong className="font-medium text-[var(--text-silver)]">Save key</strong> to keep the <code className="text-[var(--text-silver)]">.json</code>{' '}
          key file alongside your APK. Browser storage gets wiped if you clear site data or switch devices; loading your
          saved key with <strong className="font-medium text-[var(--text-silver)]">Load key</strong> lets future updates
          install right over your app without logging back into EA. (Original v1.18.1 SHA-256:{' '}
          <code className="break-all text-[var(--text-silver)]">{STOCK_V1_18_1_HASHES.apkSha256}</code>)
        </li>
      </ol>
    </section>
  );
}
