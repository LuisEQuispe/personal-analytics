# Testing and local development

## Requirements

Node 24/npm. Android is primary; Expo Go/web are supplementary. All Node tests use isolated fixtures, never personal databases. The suite covers schema 1–6, integrity, schedules, inactivity, current-day corrections, deletion/rollback, analytics/precision/units, CSV, backup/restore/recovery, preferences and production generator exclusion.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npx.cmd expo-doctor
npx.cmd expo install --check
npm.cmd audit --json
```

Use npm/npx without .cmd on other shells. Audit exits nonzero while the residual advisory remains; do not interpret that as zero vulnerabilities or apply forced fixes.

## Android builds

Use Android Studio's JDK and SDK Platform 37, Build-Tools 37.0.0, NDK 27.1.12297006 and CMake 4.1.2. The existing Windows helper reads JAVA_HOME/ANDROID_HOME or detects standard installation locations; it does not require another developer's paths or key.

```powershell
$env:PAA_INTERNAL_TEST="0"
$env:EXPO_PUBLIC_DEMO="0"
npm.cmd run android:usb
npm.cmd run build:apk
# Bundle-only validation, without building or installing an APK:
npx.cmd expo export --platform android --source-maps --output-dir .expo/validation-android
npx.cmd expo-modules-autolinking resolve --platform android --json
```

Debug development uses Metro; release bundles JavaScript/assets. The helper uses a local test signing key, not store distribution credentials. Never update an existing installation without verifying compatible signing and a current verified preventive snapshot. Never uninstall/clear personal storage to work around signature errors.

## Synthetic evaluation

```powershell
npm.cmd run demo:generate -- --end 2026-11-27 --seed 222 --habits 24
npm.cmd run demo:start
```

CLI fixtures are separate files under .demo and reject overwrites. DEMO development uses its own identity, not automatic import of the CLI file. For native QA use PAA_INTERNAL_TEST=1 with EXPO_PUBLIC_DEMO=1, verify the independent package before installation and follow backup validation/confirmation. Never place fictional records in personal storage. Migrations, activities legacy and platform-specific implementations must not be removed merely because they have no direct imports.

## Device acceptance limits

Screenshots are real Android QA captures with fictional records; see [provenance](screenshots/README.md). Complete TalkBack, enlarged text, all SAF providers, actual space exhaustion, disconnected use of every build and arbitrary physical interruptions are not certified. Native checks and Node assertions are distinct.

## CI

The minimal workflow uses Node 24, npm ci, TypeScript, ESLint and tests. Official actions are SHA-pinned, contents permission is read-only, credentials are not persisted and no custom secrets/deployment are configured. Static validation is local; no GitHub execution or publication has occurred.

## Verified local results

A clean installation from the lockfile completed with 797 installed/798 audited packages. All 119 tests, TypeScript, ESLint, Expo Doctor (20/20), the SDK 58 dependency check and dependency tree validation passed. The normal Android Hermes bundle exported successfully. Its source map excludes the synthetic generator, fingerprint and minimatch. No new APK was compiled or installed. These results apply to the unchanged application source, tests and lockfile.

Dependency findings and their runtime scope are documented in [Security](../SECURITY.md). CI configuration has been checked locally; no remote execution result is claimed.

The standalone synthetic-data command was also exercised independently: a 90-day fixture with 24 habits, 937 entries, four archived habits and 31 schedule periods passed integrity_check and foreign_key_check. It included numeric NULLs and zeros, and rerunning migrations on the populated database succeeded.
