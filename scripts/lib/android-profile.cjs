const PRODUCTION_PACKAGE = 'com.personalanalytics.app';
const TEST_PACKAGE = 'com.personalanalytics.internaltest';
function flag(env, name) {
  const value = env[name];
  if (value === undefined || value === '' || value === '0') return false;
  if (value === '1') return true;
  throw new Error(`${name} must be 0 or 1.`);
}
function androidProfile(env = process.env) {
  const demo = flag(env, 'EXPO_PUBLIC_DEMO');
  const internal = flag(env, 'PAA_INTERNAL_TEST');
  if (demo !== internal) throw new Error('DEMO requires PAA_INTERNAL_TEST=1 and EXPO_PUBLIC_DEMO=1 together; production requires both 0.');
  return { demo, mode: demo ? 'internal-test' : 'normal', package: demo ? TEST_PACKAGE : PRODUCTION_PACKAGE };
}
function validateNativeProject(gradle, profile, version, code) {
  if (!gradle.includes(`applicationId '${profile.package}'`) && !gradle.includes(`applicationId "${profile.package}"`)) throw new Error('Generated Android applicationId does not match the requested profile; build stopped.');
  if (!new RegExp(`versionCode\\s+${code}\\b`).test(gradle) || !gradle.includes(`versionName "${version}"`)) throw new Error('Generated Android version is stale; build stopped.');
}
function validateApk(badging, profile, version, code) {
  const line = badging.split(/\r?\n/).find(s => s.startsWith('package:'));
  if (!line?.includes(`name='${profile.package}'`) || !line.includes(`versionName='${version}'`) || !line.includes(`versionCode='${code}'`)) throw new Error('APK identity/version differs from the requested profile; installation/export stopped.');
}
module.exports = { androidProfile, validateNativeProject, validateApk, PRODUCTION_PACKAGE, TEST_PACKAGE };
