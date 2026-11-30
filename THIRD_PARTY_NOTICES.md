# Third-Party Notices

This repository contains zero copyrighted assets, binaries, or game code from Electronic Arts Inc. or BioWare.
The `arm64-v8a` runtime patch pack (`public/patch-pack/arm64-pack.bin`) and overlay classes (`natives/smali/`)
are assembled strictly from open-source dependencies listed below.

## Native `arm64-v8a` Libraries (14 shared objects)

1. **`libreactnativejni.so`, `libreactnativejnifb.so`, `libfb.so`, `libyoga.so`**
   - Upstream: Facebook React Native `v0.41.2` (`ReactAndroid`) built with Android NDK `r13b` (`tools/prepareNdkDeps.mjs`)
   - License: BSD-3-Clause (Yoga / React Native)

2. **`libfolly_json.so`**
   - Upstream: Facebook Folly `2016.09.26.00`
   - License: Apache-2.0

3. **`libglog.so`, `libglog_init.so`**
   - Upstream: Google `glog v0.3.3`
   - License: BSD-3-Clause

4. **`libgnustl_shared.so`**
   - Upstream: Android NDK `r13b` GNU `libstdc++` runtime
   - License: GPL-3.0 with GCC Runtime Library Exception 3.1

5. **`libjsc.so`, `libc++_shared.so`**
   - Upstream: `jsc-android` (`r241213`, WebKit JavaScriptCore) + LLVM `libc++` shared runtime
   - License: BSD-2-Clause / LGPL-2.1 (WebKit/JSC) & Apache-2.0 with LLVM Exception (`libc++`)

6. **`libimagepipeline.so`**
   - Upstream: Facebook Fresco `v0.11.0` (`imagepipeline-0.11.0.aar`)
   - License: MIT

7. **`librsjni.so`, `libRSSupport.so`, `libblasV8.so`**
   - Upstream: Android SDK Build-Tools `25.0.0` RenderScript `arm64-v8a` support libraries
   - License: Apache-2.0

## Open-Source Overlay DEX Classes (`natives/smali/`)

1. **`com.facebook.react.ReactActivity`**
   - Upstream: React Native `v0.41.2` (`ReactActivity.java`) + `smallestScreenWidthDp < 600` phone portrait guard, full-screen tablet support, and live rotation `DisplayMetricsHolder` / `ReactNativeHost` resync
   - License: BSD-3-Clause

2. **`com.facebook.react.views.webview.*`**
   - Upstream: React Native `v0.41.2` Android WebView module + auth cookie/redirect handling patches
   - License: BSD-3-Clause / MIT

3. **`com.dieam.reactnativepushnotification.modules.*`**
   - Upstream: `zo0r/react-native-push-notification` + Android 8-17 `NotificationChannel`, Android 13-17 `POST_NOTIFICATIONS` runtime permission helper, fallback local registration token, drawable `ic_notification` lookup, and Doze-safe `AlarmManager` scheduling
   - License: MIT

4. **`android.support.v4.content.WakefulBroadcastReceiver`**
   - Upstream: AOSP Android Support Library v4 (`25.3.1`) + API 26+ `startService` `RuntimeException` safety guard
   - License: Apache-2.0

## Web Application & Build Dependencies

- **React 19** & **React DOM 19** (MIT)
- **MobX** & **mobx-react-lite** (MIT)
- **fflate** (MIT) - in-memory DEFLATE/INFLATE codec
- **Tailwind CSS v4**, **clsx**, **tailwind-merge**, **Lucide Icons** (MIT / ISC)
- **Inter**, **Outfit**, **JetBrains Mono** variable fonts (SIL Open Font License 1.1)
