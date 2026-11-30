import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, openSync, closeSync, unlinkSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import profileTools from './lib/android-profile.cjs';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const kind = process.argv[2];
if (!['debug', 'release'].includes(kind)) throw new Error('Expected debug or release.');
const profile = profileTools.androidProfile();
const config = JSON.parse(readFileSync('app.json', 'utf8')).expo;
const sdk = process.env.ANDROID_HOME;
const java = process.env.JAVA_HOME;
const required = [join(java ?? '', 'bin/java.exe'), join(sdk ?? '', 'platform-tools/adb.exe'),
  join(sdk ?? '', 'build-tools/37.0.0/aapt2.exe'), join(sdk ?? '', 'ndk/27.1.12297006/source.properties'),
  join(sdk ?? '', 'cmake/4.1.2/bin/ninja.exe')];
if (!java || !sdk || required.some(path => !existsSync(path))
  || !['platforms/android-37/android.jar', 'platforms/android-37.0/android.jar'].some(path => existsSync(join(sdk, path)))) {
  throw new Error('Check JAVA_HOME, ANDROID_HOME, Platform 37, Build-Tools 37.0.0, NDK 27.1.12297006 and CMake 4.1.2.');
}
function run(command, args, capture = false) {
  const result = spawnSync(command, args, { cwd: root, env: process.env, encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit', maxBuffer: 16 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`Android command failed (${result.status ?? 'launch'}): ${command}. No uninstall or storage reset is performed.`, { cause: result.error ?? new Error(result.stderr || result.stdout || 'No diagnostic output') });
  return result.stdout ?? '';
}
const adb = (...args) => run(join(sdk, 'platform-tools/adb.exe'), ['-d', ...args], true);
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
run(join(java, 'bin/java.exe'), ['-version'], true);
if (kind === 'debug') {
  if (!profile.demo && process.env.PAA_ALLOW_PRODUCTION_INSTALL !== '1') throw new Error('USB production installation requires PAA_ALLOW_PRODUCTION_INSTALL=1 after a verified preventive backup. Use isolated QA for tests.');
  try { if (adb('get-state').trim() !== 'device') throw new Error('Unauthorized device'); }
  catch (cause) { throw new Error('Connect exactly one authorized USB Android device (ADB state device). No installation performed.', { cause }); }
}
mkdirSync('.expo', { recursive: true });
const lock = '.expo/android-build.lock';
const fd = openSync(lock, 'wx');
writeFileSync(fd, String(process.pid)); closeSync(fd);
try {
  const preserved = '.expo/native-signing-build/debug.keystore';
  const generated = 'android/app/debug.keystore';
  if (existsSync(generated)) {
    mkdirSync('.expo/native-signing-build', { recursive: true });
    if (existsSync(preserved) && digest(preserved) !== digest(generated)) throw new Error('Signing key mismatch; preserved files retained.');
    if (!existsSync(preserved)) copyFileSync(generated, preserved);
  }
  // Reconcile every profile through non-clean CNG; never blindly reuse generated files.
  run(process.execPath, ['node_modules/expo/bin/cli', 'prebuild', '--platform', 'android', '--no-install']);
  if (existsSync(preserved)) copyFileSync(preserved, generated);
  profileTools.validateNativeProject(readFileSync('android/app/build.gradle', 'utf8'), profile, config.version, config.android.versionCode);
  const abis = process.env.PAA_ANDROID_ABIS ?? 'arm64-v8a';
  if (!/^(?:arm64-v8a|armeabi-v7a|x86_64|x86)(?:,(?:arm64-v8a|armeabi-v7a|x86_64|x86))*$/.test(abis)) throw new Error('Invalid PAA_ANDROID_ABIS.');
  const tasks = kind === 'release' ? [':app:createBundleReleaseJsAndAssets', '--rerun', ':app:assembleRelease'] : [':app:assembleDebug'];
  // Invoke the same wrapper JAR directly: cmd.exe would reinterpret shell characters in paths.
  run(join(java, 'bin/java.exe'), ['-Xmx64m', '-Xms64m', '-Dorg.gradle.appname=gradlew', '-jar',
    resolve('android/gradle/wrapper/gradle-wrapper.jar'), '-p', 'android', ...tasks,
    `-PreactNativeArchitectures=${abis}`, '--init-script', '../scripts/android-cmake.init.gradle', '--console=plain']);
  const apk = resolve(`android/app/build/outputs/apk/${kind}/app-${kind}.apk`);
  profileTools.validateApk(run(join(sdk, 'build-tools/37.0.0/aapt2.exe'), ['dump', 'badging', apk], true), profile, config.version, config.android.versionCode);
  mkdirSync('.expo/apk', { recursive: true });
  const destination = `.expo/apk/personal-analytics-${profile.mode}-v${config.version}-${kind}.apk`;
  if (existsSync(destination) && digest(destination) !== digest(apk)) throw new Error('A different versioned APK already exists. It is preserved; archive explicitly before retrying.');
  if (!existsSync(destination)) copyFileSync(apk, destination);
  console.log(`Verified ${profile.package}: ${destination}`);
  if (kind === 'debug') {
    // install -r rejects incompatible signatures; never uninstall, downgrade or clear storage.
    adb('reverse', 'tcp:8081', 'tcp:8081');
    adb('install', '-r', apk);
    const launch = adb('shell', 'am', 'start', '-W', '-n', `${profile.package}/.MainActivity`);
    if (/Error:|Exception|Status:\s*(?!ok\b)\w+/i.test(launch)) throw new Error('Android launch failed; inspect Logcat.');
    console.log('Native debug launched. Metro must use the same profile flags on port 8081.');
  }
} finally { unlinkSync(lock); } // Only this process's owned build lock; never business data.
