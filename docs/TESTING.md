# Testing and local development

## Reproducible checks

Use Node 24/npm and the committed lockfile. Tests use isolated SQLite fixtures, never personal databases.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npx.cmd expo-doctor
npx.cmd expo install --check
npm.cmd audit --json
```

The current suite has **130 tests**: all 124 previous tests plus six quantity-unit regressions. The previous maintenance regressions cover profile combinations, early failures, stale native/APK identities, same-mode recovery pointers and preventive-copy failures. Coverage includes migrations 1–7, reference integrity, precision, lifecycle/history, independent analytical oracles, CSV, files, recovery and persistence. An independent external review reported 117 passing tests and two packaging checks not run because of its environment; this is distinct from the 119-test GitHub run and current local suite.

## Native profiles

| EXPO_PUBLIC_DEMO | PAA_INTERNAL_TEST | Debug and release package |
| --- | --- | --- |
| omitted or 0 | omitted or 0 | com.personalanalytics.app |
| 1 | 1 | com.personalanalytics.internaltest |
| inconsistent/invalid | any | Explicit failure before building |

The same contract is used by Expo config and scripts. Production keeps its identifier and signing key; the generator is excluded from its normal bundle. No production selector or fixture seeding is exposed.

## Android tools and builds

Use the existing Android Studio JDK, SDK Platform 37, Build-Tools 37.0.0, NDK 27.1.12297006 and CMake 4.1.2. Helpers read JAVA_HOME/ANDROID_HOME or standard local installations, validate Java/ADB and use process-local environment only. The local build helper targets Windows/ARM64 by default.

```powershell
# Standalone normal release: builds only, never installs.
$env:EXPO_PUBLIC_DEMO="0"
$env:PAA_INTERNAL_TEST="0"
npm.cmd run build:apk
# Isolated QA USB development:
$env:EXPO_PUBLIC_DEMO="1"
$env:PAA_INTERNAL_TEST="1"
npm.cmd run android:usb
# Start Metro in another terminal with the same two flags:
npm.cmd start
```

USB requires exactly one authorized physical device (ADB state device). No device or a failed command stops the script. Production USB installation also requires PAA_ALLOW_PRODUCTION_INSTALL=1, set explicitly only after a verified current preventive backup. This is not required for a release build that does not install.

The helper invokes Gradle’s generated wrapper JAR directly with Java, preserving its default JVM memory options and avoiding shell interpretation of paths. JAVA_OPTS/GRADLE_OPTS shell strings are not parsed; use explicit Gradle configuration instead. Both builds preserve/compare the local signing key and run non-clean Expo CNG before compiling. They verify generated applicationId/version and aapt2's actual APK package/version. They never blindly reuse another profile's native directory. An exclusive .expo/android-build.lock prevents concurrent builds; after a crash, inspect the recorded PID and running Gradle/Node processes before manually removing only a confirmed stale lock. Never use --clean to solve a signing or profile error. Never uninstall or clear production storage.

Versioned artifacts are .expo/apk/personal-analytics-normal-v1.0.4-release.apk and the equivalent internal-test artifact. Existing different artifacts are retained rather than overwritten. Release includes JavaScript/assets and needs no Metro. USB debug requires Metro; Expo Go/web remain supplementary. Build profiles must run sequentially. Verify signatures against the installed/previous APK before an authorized update; a checkout without the original key cannot update that installation.

## Bundle and synthetic data checks

```powershell
$env:EXPO_PUBLIC_DEMO="0"
$env:PAA_INTERNAL_TEST="0"
npx.cmd expo export --platform android --source-maps --output-dir .expo/validation-android
npm.cmd run demo:generate -- --end 2026-11-27 --seed 222 --habits 24
npm.cmd run demo:start
```

CLI fixtures under .demo reject overwrites; demo:start sets both internal flags only for its child. It does not automatically import the CLI file. Fixtures and snapshots never enter Git. Use a different seed for a new fixture, not deletion of an existing file. QA package/storage, appearance and backup identities stay separate from production.

## Backup conservation policy

| File class | Conservation rule |
| --- | --- |
| Active database, control DB and WAL/SHM/journal companions | Protected; never manually delete or copy an open WAL main file as backup. |
| Pointer-referenced active and preventive generations | Protected recovery state; do not delete or overwrite. |
| Original database and earlier generations | Retain. Age or quantity alone never proves irrelevance. |
| Internal snapshots/preventive copies | Retain; may be the only verified recovery copy. |
| Imported candidates, rejected/partial copies | Retain if ownership, open handles or recovery relevance cannot be proved. No automatic purge. |
| User-created external backups | Outside any internal cleanup policy; never deleted automatically. |
| Isolated test fixtures | Keep outside production. Test teardown only removes the test's exact owned temporary directory. |

No backup/data deletion is implemented in this iteration. A manual cleanup would need an exact inventory, known provenance, healthy cold reopen, verified external copy, proof that no active/control/preventive/queued operation references the file, and explicit authorization. Without that evidence, retain it. No arbitrary maximum age/count, no cleanup on startup/error, and no new cleanup UI with unreliable estimates. Monitor available space before restoring and keep trusted external copies; backups lack application-level encryption.

Cancellation before choosing an export directory creates no snapshot. Successful restore retains the old generation/preventive, rejected copies do not replace active data, and failed preventive creation must not close the active connection. Existing tests cover corruption, cancellation, read/write failures, interrupted pointer commits and simulated ENOSPC. They do not certify every physical storage failure or document provider.

## CI and acceptance

The published 1.0.2 [quality run](https://github.com/LuisEQuispe/personal-analytics/actions/runs/46335152790) passed 119 tests, install, types and lint. Updated quality checks run on pushes to main, PRs targeting main and manual dispatch. Actions remain SHA-pinned, read-only and without custom secrets or deployment. Doctor stays a local release check: adding an unpinned network-dependent npx tool to every PR adds little deterministic coverage.

The [1.0.3 quality run](https://github.com/LuisEQuispe/personal-analytics/actions/runs/46341741233) passed installation, types, lint and 124 tests. A separate official CodeQL workflow performs JavaScript/TypeScript analysis for public repositories, build-mode none, standard queries and job-scoped security-events write. Its first successful execution identified an environment-path shell warning in the local Android helper. The helper now invokes the same Gradle wrapper JAR directly with Java and separate arguments, without cmd.exe; no application code or APK changed. Remote results apply only to commits that have actually run. No paid service or extra project dependency is required.

Real Android screenshots with fictional records are retained in [screenshots](screenshots/README.md). No new production installation or physical acceptance is claimed. Complete TalkBack navigation, enlarged-text coverage, provider diversity, physical space exhaustion and arbitrary interruptions remain unconfirmed. Node assertions, bundles, native compilation and physical operation are separate evidence categories. See [Security](../SECURITY.md) and [Changelog](../CHANGELOG.md).

## v1.0.4 regression scope

Six new tests cover known/custom identifiers, whitespace/NFC and case-sensitive symbols, invalid input, exact row/ID/index/trigger preservation in 6→7, injected DDL rollback and FK restoration, historical unit locks, numerical precision, zero/NULL/missing, independent SQL aggregates, CSV snapshots, consistent WAL backup, reopening, isolated restore, old schema6 backups and rejection of malformed custom identifiers. The 124 existing tests remain; only hard-coded current/future-schema expectations follow DATABASE_VERSION now. Schema1–6 backups remain readable; do not downgrade a schema7 database to 1.0.3. No personal database is used for destructive tests.

Physical destructive checks use the isolated internal package only; production history remains read-only during acceptance.

### v1.0.4 native validation — 2026-12-01

The authorized normal update reused the existing signed 1.0.4/code9 APK. A current preventive Backup API/SAF copy was verified before installation. The isolated 6→7 rehearsal and the native migration passed integrity_check, foreign_key_check and full business-row comparison. Consistent pre/post backups match every business row, including snapshots, schedules, inactivity and legacy activities. Launch/reopen succeeded; appearance selection remained unchanged. No personal records or units were edited, and no test entries were created in production. Existing recorded habits retain their unit lock; a different intended historical unit cannot be inferred or silently corrected.

Physical tests used only the separate internal package: grouped catalog/search, kg and a reusable custom unit, empty-unit validation, creation and safe unit editing before entries, 12.345 kg, zero with a pending state, NULL correction, cold reopen, filtered history and analytical chart/metrics. Save CSV opened the Android directory picker, Share opened the independent sharing flow, and cancellation was handled. All 949 external UTF-8 CSV rows matched independent SQL, including exact units, zero and decimals. An externally saved Backup API copy passed identity/schema/business/integrity/FK validation; native restoration completed with a preventive copy and all business rows equal afterward. Clear/dark selection and selector rendering were sampled; dark preference persisted after cold restart. Screenshots use only the internal QA interface.

The internal package was removed only after comparison with an independently regenerated fixture plus the two precisely identified fictional test habits, and after preserving a verified external backup, CSV, APK and private evidence. Normal storage and external backups were retained. No new application errors were found in sampled Logcat. No recompilation, dependency update, schema adjustment or runtime code fix was needed during acceptance.

130/130 tests, TypeScript, ESLint, Doctor20/20, signed native builds and production-bundle/source checks from preparation remain valid and were not repeated without a code/dependency change. Remote CI reports the checks actually executed on the public commit. Exhaustive TalkBack/enlarged text, all chart/theme combinations, diverse document providers, physical ENOSPC/interruption and unplugged/airplane-mode acceptance of this exact APK remain unconfirmed. Automated failure tests are not physical failure acceptance. Known minimatch tooling exposure remains documented in SECURITY.md.

### Compatible tooling security correction

After GitHub surfaced the Windows cross-spawn advisory, only that transitive lock entry advanced 7.0.6→7.1.2 within existing ranges. Repeated types/lint/130 tests and Doctor20/20 passed; Windows npm.cmd and executable-argument smoke checks passed. A fresh audit returned three moderate minimatch records and zero high/critical. Cross-spawn is absent from the inspected native bundle, so no APK rebuild or data migration was repeated. See [Security](../SECURITY.md) for official advisories and scope.
