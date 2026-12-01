# Changelog

## 1.0.4

- Add mass, volume, length and counting/learning units, plus validated custom units. Keep all existing stored identifiers.
- Provide a compact grouped/searchable unit selector, reuse existing custom units and retain measurement locks.
- Increment business schema to 7 because schema 6 hard-coded five quantity units. Rebuild only the two affected tables atomically, preserving rows/IDs, dependent indexes/triggers, foreign keys and backup metadata. Never convert values or rewrite historical units.
- Keep quantity precision, zero/NULL/no-entry distinctions, boolean/duration behavior, statistics, CSV and protected backup/restore contracts. Schema 1–6 backups remain supported; schema 7 requires version 1.0.4 or newer.
- Preserve 124 tests and add six unit, migration, rollback, analytical, export and backup regressions. No new dependencies.
- Native update validated with consistent pre/post backups and exact business-row preservation. Isolated Android QA verified new units, precision, history, analytics, CSV and backup/restore.

- Resolve the newly surfaced Windows cross-spawn advisory with the compatible transitive 7.1.2 lockfile fix; direct/native dependencies and the installed APK are unchanged.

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
