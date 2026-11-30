# Changelog

## 1.0.3

- Reject incomplete DEMO/native profiles; all synthetic builds use the internal Android package.
- Share profile validation across Expo, USB debug and release; reconcile non-clean CNG, preserve signing, verify native/APK identity and prevent concurrent profile builds.
- Require explicit production USB installation opt-in; preserve versioned APKs and stop on ADB/tool/launch errors.
- Restrict recovery pointers to their own data mode. Keep all backups/generations; document a conservative, authorization-based retention policy.
- Add five regression tests, main push/PR CI triggers and a separate SHA-pinned official CodeQL workflow.
- Invoke the existing Gradle wrapper JAR directly with Java instead of cmd.exe, addressing the first CodeQL environment-path warning without changing the application bundle.
- Update public documentation after the actual GitHub publication. No business schema or dependency-version changes.

## 1.0.2

- Share coherent daily reads and avoid redundant work in hidden tabs.
- Preserve the creation form after restoration and keep the stable SDK 58 dependency tree.
- Publish bilingual documentation, real fictional-data screenshots, MIT license and independent public history. Initial GitHub quality run passed 119 tests.

## 1.0.1

- Add transactional habit deletion/reactivation, safe category handling and current-day entry corrections/removal; preserve historical inactivity through schema 6.

## 1.0.0

- Local personal release with offline daily habits, history, descriptive analytics, CSV, verified SQLite recovery, themes and original visual identity.
