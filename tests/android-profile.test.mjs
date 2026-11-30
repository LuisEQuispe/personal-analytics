import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
const require = createRequire(import.meta.url);
const { androidProfile, validateNativeProject, validateApk } = require('../scripts/lib/android-profile.cjs');
const configure = require('../app.config.js');
const base = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo;

test('Android profiles: default/normal and explicit QA resolve matching packages in Expo for debug and release', () => {
  const original = { ...process.env };
  try {
    for (const build of ['debug', 'release']) for (const [demo, internal] of [[undefined, undefined], ['0', '0'], ['1', '1']]) {
      for (const [key, value] of [['EXPO_PUBLIC_DEMO', demo], ['PAA_INTERNAL_TEST', internal]]) {
        if (value === undefined) delete process.env[key]; else process.env[key] = value;
      }
      const p = androidProfile();
      assert.equal(configure({ config: base }).android.package, p.package, build);
      assert.equal(p.package, demo === '1' ? 'com.personalanalytics.internaltest' : 'com.personalanalytics.app');
      assert.equal(base.android.package, 'com.personalanalytics.app');
    }
  } finally { for (const key of ['EXPO_PUBLIC_DEMO', 'PAA_INTERNAL_TEST']) { if (original[key] === undefined) delete process.env[key]; else process.env[key] = original[key]; } }
});

test('Android profiles: incomplete/contradictory flags and invalid values fail before tool or device access', () => {
  for (const [demo, internal] of [['1', '0'], ['1', ''], ['0', '1'], ['', '1'], ['true', '1'], ['0', 'false']]) {
    const env = { ...process.env, EXPO_PUBLIC_DEMO: demo, PAA_INTERNAL_TEST: internal, JAVA_HOME: '', ANDROID_HOME: '' };
    assert.throws(() => androidProfile(env));
    for (const build of ['debug', 'release']) {
      const result = spawnSync(process.execPath, ['scripts/android-run.mjs', build], { env, encoding: 'utf8' });
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /DEMO requires|must be 0 or 1/);
      assert.doesNotMatch(result.stdout, /prebuild|Gradle|installed/);
    }
  }
});

test('Android artifacts: stale/opposite native profiles and APK identities cannot pass debug or release guards', () => {
  for (const demo of ['0', '1']) {
    const p = androidProfile({ EXPO_PUBLIC_DEMO: demo, PAA_INTERNAL_TEST: demo });
    const gradle = `applicationId '${p.package}'\nversionCode ${base.android.versionCode}\nversionName "${base.version}"`;
    const apk = `package: name='${p.package}' versionCode='${base.android.versionCode}' versionName='${base.version}'`;
    assert.doesNotThrow(() => validateNativeProject(gradle, p, base.version, base.android.versionCode));
    assert.doesNotThrow(() => validateApk(apk, p, base.version, base.android.versionCode));
    const opposite = androidProfile({ EXPO_PUBLIC_DEMO: demo === '0' ? '1' : '0', PAA_INTERNAL_TEST: demo === '0' ? '1' : '0' });
    assert.throws(() => validateNativeProject(gradle, opposite, base.version, base.android.versionCode), /applicationId/);
    assert.throws(() => validateApk(apk, opposite, base.version, base.android.versionCode), /identity/);
    assert.throws(() => validateNativeProject(gradle, p, base.version, base.android.versionCode + 1), /stale/);
    assert.throws(() => validateApk(apk, p, '99.0.0', base.android.versionCode), /identity/);
  }
});
