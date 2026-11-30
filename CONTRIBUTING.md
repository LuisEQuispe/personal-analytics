# Contributing

Keep changes focused on reproducible defects, practical user needs or compatible security updates. Explain the trigger, expected behavior and verification steps. Use fictional data only.

Follow route → screen → hook → repository → SQLite. Keep SQL parameterized, foreign keys enabled, migrations incremental and destructive changes transactional. Preserve civil dates, historical snapshots, units and normal/QA storage isolation. Never copy an open WAL database for backup or remove recovery generations automatically.

Use Node 24 and the committed lockfile. Run `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npx expo-doctor` and `npx expo install --check`. See [Testing](docs/TESTING.md) for isolated fixtures and native builds. Report actual device checks separately from Node assertions.

Avoid unrelated refactors, SDK upgrades and new dependencies. Do not commit databases, CSV, APKs, signing keys, environment secrets or device diagnostics. See [Security](SECURITY.md) before reporting a sensitive issue.

For native QA set both EXPO_PUBLIC_DEMO and PAA_INTERNAL_TEST to 1. For production set both to 0. Never use a DEMO-only flag: contradictory profiles are rejected. Read the build, recovery-retention and manual acceptance sections in TESTING before device operations. Do not resolve a stale build lock or signing mismatch by deleting data.
