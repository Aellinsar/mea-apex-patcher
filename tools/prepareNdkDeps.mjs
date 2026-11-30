import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const CACHE = path.join(ROOT, 'cache');
const RN_DIR = path.join(ROOT, 'rn', 'react-native-0.41.2');
const TP = path.join(ROOT, 'tp');
const NDK_DIR = path.join(ROOT, 'ndk');

function extractSoFromAar(aarPath, entryPath, outPath) {
  const buf = fs.readFileSync(aarPath);
  for (let off = buf.length - 22; off >= Math.max(0, buf.length - 65557); off--) {
    if (buf.readUInt32LE(off) === 0x06054b50 && off + 22 + buf.readUInt16LE(off + 20) === buf.length) {
      const total = buf.readUInt16LE(off + 10);
      let pos = buf.readUInt32LE(off + 16);
      for (let i = 0; i < total; i++) {
        const method = buf.readUInt16LE(pos + 10);
        const compSize = buf.readUInt32LE(pos + 20);
        const nameLen = buf.readUInt16LE(pos + 28);
        const extraLen = buf.readUInt16LE(pos + 30);
        const commentLen = buf.readUInt16LE(pos + 32);
        const lfh = buf.readUInt32LE(pos + 42);
        const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
        if (name === entryPath) {
          const dataOff = lfh + 30 + buf.readUInt16LE(lfh + 26) + buf.readUInt16LE(lfh + 28);
          const comp = buf.subarray(dataOff, dataOff + compSize);
          fs.writeFileSync(outPath, method === 0 ? comp : zlib.inflateRawSync(comp));
          return;
        }
        pos += 46 + nameLen + extraLen + commentLen;
      }
    }
  }
  throw new Error(`Missing ${entryPath} in ${aarPath}`);
}

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function copyTreeFiltered(srcDir, dstDir, filterFn = () => true) {
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name);
    const dst = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyTreeFiltered(src, dst, filterFn);
    } else if (filterFn(src, entry.name)) {
      ensureDir(path.dirname(dst));
      fs.copyFileSync(src, dst);
    }
  }
}

function extractTar(archivePath, destDir, extraArgs = []) {
  ensureDir(destDir);
  execFileSync('tar.exe', ['-xf', archivePath, '-C', destDir, ...extraArgs], { stdio: 'inherit' });
}

function extractTarIfMissing(archivePath, markerPath, destDir, extraArgs = []) {
  if (fs.existsSync(markerPath)) {
    console.log(`Skipping already extracted: ${markerPath}`);
    return;
  }
  extractTar(archivePath, destDir, extraArgs);
}

console.log('1. Extracting NDK r13b, React Native 0.41.2, and C++ dependencies...');
extractTarIfMissing(
  path.join(CACHE, 'android-ndk-r13b-windows-x86_64.zip'),
  path.join(NDK_DIR, 'android-ndk-r13b', 'ndk-build.cmd'),
  NDK_DIR,
);
extractTarIfMissing(
  path.join(CACHE, 'react-native-0.41.2.tar.gz'),
  path.join(RN_DIR, 'ReactAndroid', 'src', 'main', 'jni', 'Application.mk'),
  path.join(ROOT, 'rn'),
);

const TMP_EXTRACT = path.join(CACHE, 'extracted');
extractTarIfMissing(
  path.join(CACHE, 'boost_1_57_0.tar.gz'),
  path.join(TMP_EXTRACT, 'boost_1_57_0', 'boost', 'config.hpp'),
  TMP_EXTRACT,
  ['boost_1_57_0/boost'],
);
extractTarIfMissing(
  path.join(CACHE, 'double-conversion-1.1.1.tar.gz'),
  path.join(TMP_EXTRACT, 'double-conversion-1.1.1', 'src', 'double-conversion.cc'),
  TMP_EXTRACT,
);
extractTarIfMissing(
  path.join(CACHE, 'folly-2016.09.26.00.tar.gz'),
  path.join(TMP_EXTRACT, 'folly-2016.09.26.00', 'folly', 'dynamic.cpp'),
  TMP_EXTRACT,
);
extractTarIfMissing(
  path.join(CACHE, 'glog-0.3.3.tar.gz'),
  path.join(TMP_EXTRACT, 'glog-0.3.3', 'src', 'logging.cc'),
  TMP_EXTRACT,
);
extractTarIfMissing(
  path.join(CACHE, 'jsc-android-241213.1.0.tgz'),
  path.join(TMP_EXTRACT, 'package', 'dist', 'org', 'webkit', 'android-jsc', 'r241213', 'android-jsc-r241213.aar'),
  TMP_EXTRACT,
);

const RN_TP = path.join(RN_DIR, 'ReactAndroid', 'src', 'main', 'jni', 'third-party');

console.log('2. Preparing third-party-ndk/boost...');
const tpBoost = path.join(TP, 'boost');
ensureDir(tpBoost);
fs.copyFileSync(path.join(RN_TP, 'boost', 'Android.mk'), path.join(tpBoost, 'Android.mk'));
copyTreeFiltered(
  path.join(TMP_EXTRACT, 'boost_1_57_0', 'boost'),
  path.join(tpBoost, 'boost_1_57_0', 'boost'),
  (_, name) => name.endsWith('.hpp'),
);

console.log('3. Preparing third-party-ndk/double-conversion...');
const tpDc = path.join(TP, 'double-conversion');
ensureDir(path.join(tpDc, 'double-conversion'));
fs.copyFileSync(path.join(RN_TP, 'double-conversion', 'Android.mk'), path.join(tpDc, 'Android.mk'));
copyTreeFiltered(
  path.join(TMP_EXTRACT, 'double-conversion-1.1.1', 'src'),
  path.join(tpDc, 'double-conversion'),
);
const dcUtilsPath = path.join(tpDc, 'double-conversion', 'utils.h');
let dcUtils = fs.readFileSync(dcUtilsPath, 'utf8');
if (!dcUtils.includes('defined(__aarch64__)')) {
  dcUtils = dcUtils.replace(
    'defined(__ARMEL__) || defined(__avr32__)',
    'defined(__ARMEL__) || defined(__aarch64__) || defined(__avr32__)',
  );
  fs.writeFileSync(dcUtilsPath, dcUtils, 'utf8');
}

console.log('4. Preparing third-party-ndk/folly...');
const tpFolly = path.join(TP, 'folly');
ensureDir(tpFolly);
fs.copyFileSync(path.join(RN_TP, 'folly', 'Android.mk'), path.join(tpFolly, 'Android.mk'));
copyTreeFiltered(
  path.join(TMP_EXTRACT, 'folly-2016.09.26.00', 'folly'),
  path.join(tpFolly, 'folly'),
);

console.log('5. Preparing third-party-ndk/glog...');
const tpGlog = path.join(TP, 'glog');
ensureDir(tpGlog);
fs.copyFileSync(path.join(RN_TP, 'glog', 'Android.mk'), path.join(tpGlog, 'Android.mk'));
fs.copyFileSync(path.join(RN_TP, 'glog', 'config.h'), path.join(tpGlog, 'config.h'));
copyTreeFiltered(
  path.join(TMP_EXTRACT, 'glog-0.3.3', 'src'),
  path.join(tpGlog, 'glog-0.3.3', 'src'),
);
const glogTokens = {
  ac_cv_have_unistd_h: '1',
  ac_cv_have_stdint_h: '1',
  ac_cv_have_systypes_h: '1',
  ac_cv_have_inttypes_h: '1',
  ac_cv_have_libgflags: '0',
  ac_google_start_namespace: 'namespace google {',
  ac_cv_have_uint16_t: '1',
  ac_cv_have_u_int16_t: '1',
  ac_cv_have___uint16: '0',
  ac_google_end_namespace: '}',
  ac_cv_have___builtin_expect: '1',
  ac_google_namespace: 'google',
  ac_cv___attribute___noinline: '__attribute__ ((noinline))',
  ac_cv___attribute___noreturn: '__attribute__ ((noreturn))',
  ac_cv___attribute___printf_4_5: '__attribute__((__format__ (__printf__, 4, 5)))',
};
for (const tpl of ['logging.h.in', 'raw_logging.h.in', 'stl_logging.h.in', 'vlog_is_on.h.in']) {
  const srcTpl = path.join(TMP_EXTRACT, 'glog-0.3.3', 'src', 'glog', tpl);
  let text = fs.readFileSync(srcTpl, 'utf8');
  for (const [k, v] of Object.entries(glogTokens)) {
    text = text.replaceAll(`@${k}@`, v);
  }
  const outName = tpl.replace(/\.in$/, '');
  fs.writeFileSync(path.join(tpGlog, outName), text, 'utf8');
  fs.writeFileSync(path.join(tpGlog, 'glog-0.3.3', 'src', 'glog', outName), text, 'utf8');
}

console.log('6. Preparing third-party-ndk/jsc + staging Fresco & JSC runtime libs...');
const tpJsc = path.join(TP, 'jsc');
ensureDir(path.join(tpJsc, 'JavaScriptCore'));
ensureDir(path.join(tpJsc, 'jni', 'arm64-v8a'));
fs.copyFileSync(path.join(RN_TP, 'jsc', 'Android.mk'), path.join(tpJsc, 'Android.mk'));
const jscIncludeSrc = path.join(TMP_EXTRACT, 'package', 'dist', 'include');
for (const h of fs.readdirSync(jscIncludeSrc)) {
  if (h.endsWith('.h')) {
    fs.copyFileSync(path.join(jscIncludeSrc, h), path.join(tpJsc, 'JavaScriptCore', h));
  }
}

const STAGING_ARM64 = path.join(ROOT, 'natives', 'arm64-v8a');
ensureDir(STAGING_ARM64);

const jscDist = path.join(TMP_EXTRACT, 'package', 'dist', 'org', 'webkit');
const jscAar = path.join(jscDist, 'android-jsc', 'r241213', 'android-jsc-r241213.aar');
const jscCppAar = path.join(jscDist, 'android-jsc-cppruntime', 'r241213', 'android-jsc-cppruntime-r241213.aar');
const frescoAar = path.join(CACHE, 'imagepipeline-0.11.0.aar');

extractSoFromAar(jscAar, 'jni/arm64-v8a/libjsc.so', path.join(tpJsc, 'jni', 'arm64-v8a', 'libjsc.so'));
extractSoFromAar(jscAar, 'jni/arm64-v8a/libjsc.so', path.join(STAGING_ARM64, 'libjsc.so'));
extractSoFromAar(jscCppAar, 'jni/arm64-v8a/libc++_shared.so', path.join(STAGING_ARM64, 'libc++_shared.so'));
extractSoFromAar(frescoAar, 'jni/arm64-v8a/libimagepipeline.so', path.join(STAGING_ARM64, 'libimagepipeline.so'));

console.log('7. Copying arm64-v8a RenderScript libs from Android SDK build-tools 25.0.0...');
const RS_BASE = 'C:/Users/Matt/AppData/Local/Android/Sdk/build-tools/25.0.0/renderscript/lib';
fs.copyFileSync(path.join(RS_BASE, 'packaged', 'arm64-v8a', 'librsjni.so'), path.join(STAGING_ARM64, 'librsjni.so'));
fs.copyFileSync(path.join(RS_BASE, 'packaged', 'arm64-v8a', 'libRSSupport.so'), path.join(STAGING_ARM64, 'libRSSupport.so'));
fs.copyFileSync(path.join(RS_BASE, 'blas', 'arm64-v8a', 'libblasV8.so'), path.join(STAGING_ARM64, 'libblasV8.so'));

console.log('8. Updating ReactAndroid Application.mk for arm64-v8a...');
const appMkPath = path.join(RN_DIR, 'ReactAndroid', 'src', 'main', 'jni', 'Application.mk');
const appMk = [
  'APP_BUILD_SCRIPT := Android.mk',
  'APP_ABI := arm64-v8a',
  'APP_PLATFORM := android-21',
  'APP_MK_DIR := $(dir $(lastword $(MAKEFILE_LIST)))',
  'NDK_MODULE_PATH := $(APP_MK_DIR)$(HOST_DIRSEP)$(THIRD_PARTY_NDK_DIR)$(HOST_DIRSEP)$(REACT_COMMON_DIR)$(HOST_DIRSEP)$(APP_MK_DIR)first-party',
  'APP_STL := gnustl_shared',
  'APP_LDFLAGS := -Wl,--build-id',
  'APP_CFLAGS += -Wno-error',
  'NDK_TOOLCHAIN_VERSION := 4.9',
  '',
].join('\n');
fs.writeFileSync(appMkPath, appMk, 'utf8');

console.log('DONE prepare_ndk_deps');
