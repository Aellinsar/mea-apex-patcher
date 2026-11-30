# Mass Effect: Andromeda APEX HQ Patcher

**Live Web Patcher:** https://apex.arwam.com

An open-source, 100% client-side browser APK patcher by [ARWAM](https://arwam.com) that revives the delisted **Mass Effect: Andromeda APEX HQ** (`com.ea.gp.masseffectandromedacompanion` `v1.18.1`, `versionCode=11801`) on modern 64-bit-only Android 14-17 phones and tablets.

Zero APK files, zero BioWare art/strings, and zero EA game bytecode are hosted in this repository or uploaded anywhere. Your browser transforms and signs your own untouched `v1.18.1` APK locally inside an isolated Web Worker in ~2 seconds.

## What It Fixes

- **64-Bit Native Execution (`arm64-v8a`)**: The original 2017 Play Store release shipped only 32-bit `armeabi-v7a` and `x86` `.so` binaries, causing modern 64-bit-only phones and tablets (Pixel 7-9+, Pixel Tablet, Android 14-17) to reject installation with `INSTALL_FAILED_NO_MATCHING_ABIS`. The patcher replaces them with 14 open-source `arm64-v8a` runtime libraries (`React Native 0.41.2`, `jsc-android r241213`, `Fresco 0.11.0`, `Folly`, `glog`, GNU `libstdc++`, and `RenderScript`).
- **2-Stage EA Help SSO Sign-In (`Module 2147` + WebView Overlay)**: Submitting credentials directly under the retired `ME4-MOBILE-COMPANION` login profile fails server-side with `"We're experiencing technical difficulties"`. The patcher bootstraps interactive sign-in through `origin_CE` (EA Help SSO) to establish `.ea.com` session cookies inside the app's WebView, then transparently exchanges a stock `ME4-MOBILE-COMPANION` authorization code while keeping 100% stock EA/Orbit wire headers.
- **Android 14-17 Target SDK & Local Strike Team Notifications (`Modules 0, 420, 2135, 2159, 2184` + Push Overlay)**: Upgrades binary `AndroidManifest.xml` (`minSdkVersion=21`, `targetSdkVersion=34` to clear Play Protect's legacy Android SDK block, explicit API 31+ `android:exported` flags, API 30+ `<queries>` URL visibility, `POST_NOTIFICATIONS`, `org.apache.http.legacy`, `usesCleartextTraffic=true`, and disables retired Instabug/Google Analytics receivers), stubs retired Universal Analytics native calls, adds an API 26+ `NotificationChannel` plus an Android 13-17 `POST_NOTIFICATIONS` permission helper, replaces retired 2017 GCM server push with Doze-safe local `AlarmManager` Strike Team mission-complete notifications, fixes missing onboarding consent persistence, and guards `WakefulBroadcastReceiver` against background `startService` crashes.
- **Full-Size Native Tablet Layout & Live Rotation**: Unlocks `MainActivity` orientation and enables `resizeableActivity=true`, `<supports-screens android:resizeable="true">`, `android.max_aspect=3.0`, and live `configChanges` handling so tablets (`smallestScreenWidthDp >= 600`) render natively full-screen in portrait or landscape, dynamically rebuild React Native `Dimensions` and `StyleSheet` widths in-place on rotation without reloading the app or logging in again, and keep phones (`< 600dp`) locked to portrait.
- **Strike Team Session Refresh & Clock-Skew Fixes (`Modules 2182, 2226, 2302, 2466, 2469`)**: Propagates HTTP `401` responses so expired Orbit sessions automatically refresh instead of failing silently on Strike Team loads or reward pack claims, fixes inverted server clock-skew math on mission countdown timers, awaits concurrent-game checks before resolving missions, refreshes Strike Teams on `AppState` resume, and surfaces actual Orbit JSON `reason` strings in error modals.

## Step-by-Step Usage

1. **Source Your Stock v1.18.1 APK**
   Provide an untouched monolithic `com.ea.gp.masseffectandromedacompanion` `v1.18.1` (`versionCode=11801`) `.apk` from an existing device backup or trusted archive (split `.apks`/`.xapk` bundles are not required). The patcher verifies archive structure and SHA-256 digests directly in your browser:
   - **Official Stock APK SHA-256**: `25dcc3748bef1eaea67832b295b5c2748e2f5e3ccbd7cd931e3d29f01147ec51`
   - **Stock `classes.dex` SHA-256**: `56c1a891b08794b6d387c5ef247f27b84f9fb494413e1f8f22af19f7f29617fe`
   - **Stock `assets/index.android.bundle` SHA-256**: `2cf9420c12ba4b7ddea137c0930e040d498c07642300e60ab290022a4d2c8b8d`

2. **Patch & Sign Locally in the Browser**
   Open https://apex.arwam.com on your Android device or desktop browser, drop or browse to the stock `.apk`, and click **Patch APK**. Download the generated `MassEffect_APEX_HQ_1.18.1_arm64_patched.apk`.

3. **Install on Android 14-17 (Play Protect Note)**
   Open the downloaded `.apk` on your Android phone or tablet, or install over USB/Wi-Fi debugging with `adb install -r MassEffect_APEX_HQ_1.18.1_arm64_patched.apk`.
   - **Google Play Protect Prompt**: Because the patched APK is signed locally in your browser rather than by EA's Play Store release key, Play Protect may display **"Unrecognized app developer"** on first install. Tap **More details -> Install anyway** to complete installation. (Google accounts enrolled in **Google Advanced Protection** block file-manager APK sideloading and must install via `adb install -r`.)
   - If you previously installed a copy of APEX HQ signed with a different certificate, uninstall the old copy first before installing the newly signed APK (if your device uses Android Private Space or a Work Profile, use **Settings -> Apps -> APEX HQ -> ⋮ -> Uninstall for all users**).

## Signing Key Backup (`Save key` / `Load key`)

On first visit, the patcher generates a local `RSA-2048` (`SHA-256`) signing certificate via WebCrypto and caches it in `localStorage` (`mea_patcher_signing_key_v1`).

- **Always save a `.json` backup**: Browser storage is temporary and will be cleared if you wipe site data, use private/incognito browsing, or switch devices. Click **Save key** (or **Save Signing Key Backup (.json)** after patching) and keep that file alongside your APK.
- **Seamless future updates**: Whenever you patch a newer update later (even on another computer or phone), click **Load key** and select your saved `.json` file before patching so Android installs the update cleanly in place without uninstalling or losing your EA login session.

## How It Works (Zero Proprietary Bytes Hosted)

1. **Open-Source Native Stack (`public/patch-pack/arm64-pack.bin`)**: Injects 14 `arm64-v8a` open-source `.so` binaries (`React Native v0.41.2`, `jsc-android r241213`, `Fresco 0.11.0`, `Folly`, `glog`, GNU `libstdc++`, `RenderScript`) built reproducibly with Android NDK `r13b` (`tools/prepareNdkDeps.mjs`).
2. **Overlay DEX Layering (`classes.dex` + `classes2.dex`)**: Places a `59 KB` open-source overlay DEX (`natives/smali/`: `ReactActivity`, `ReactWebViewManager`/`ReactWebViewClient`, `RNPushNotification*`, `WakefulBroadcastReceiver`) at `classes.dex` and shifts your untouched stock `classes.dex` raw to `classes2.dex`.
3. **Targeted JS Bundle Patching (`src/patcher/bundlePatcher.ts`)**: Applies surgical runtime patches across Modules `0`, `45`, `72`, `74`, `420`, `2135`, `2147`, `2159`, `2160`, `2182`, `2184`, `2226`, `2302`, `2466`, and `2469`, plus reactive `Dimensions`/`StyleSheet` bindings across all 59 screen/style modules.
4. **Binary Manifest, 4-Byte Alignment & V1/V2 Signing (`src/patcher/manifestPatcher.ts`, `src/patcher/apkSigner.ts`)**: Updates binary `AndroidManifest.xml`, 4-byte aligns uncompressed `resources.arsc`, and signs both JAR (`v1`) and `APK Sig Block 42` (`v2`) schemes in memory via WebCrypto.

Full upstream versions and open-source licenses for every native binary, overlay class, and web dependency are documented in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).

## CLI & Development Commands

```bash
# Install dependencies
npm install

# Start local Vite dev server (http://localhost:3005)
npm run dev

# Start Vite + fail-closed Cloudflare Tunnel preview (reads gitignored tools/tunnel/config.yml)
npm run net
npm run net:gameday # Force WARP fallback allowlist during ISP match-day blocks

# Typecheck, build production bundle (./dist), and run unit + cleanliness tests
npm run lint
npm run build
npm test

# Patch a stock v1.18.1 APK from the command line
npm run patch:cli -- path/to/stock_1.18.1.apk path/to/output_arm64.apk

# Rebuild public/patch-pack/{arm64-pack.bin,manifest.json} from natives/
npm run build:pack
```

## License & Disclaimer

Released under the [MIT License](./LICENSE). Third-party open-source attributions are listed in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).

This project is an independent, non-commercial community interoperability and software preservation tool. It is not affiliated with, endorsed by, or sponsored by Electronic Arts Inc. or BioWare.
