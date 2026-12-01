<p align="center"><img src="assets/images/icon.png" width="88" alt="Personal Analytics icon" /></p>

# Personal Analytics

**A private, offline-first Android habit journal with descriptive analytics.**

[English](README.md) · [Español](README.es.md)

Personal routines are easier to understand when records, context and history stay together. Personal Analytics supports quick daily recording and makes existing data readable through calendars, charts and CSV—without accounts, servers, synchronization or personal scores.

**Version 1.0.4 · personal local release · corrective maintenance.** The interface is in Spanish. This is a Systems and Informatics Engineering portfolio project developed iteratively with AI-assisted coding and automated checks; physical acceptance is reported separately, not inferred from tests.

## Product

- Boolean, quantity and duration habits, organized by category.
- Grouped, searchable quantity units with custom names; historical identifiers and precision preserved.
- Daily or weekday schedules with historical validity; frequency changes start tomorrow.
- Quick recording, correction and removal of today's entries; zero, NULL and no entry stay distinct.
- Editing, archiving, reactivation, search and confirmed permanent deletion.
- Read-only history and calendar; descriptive statistics for 7/30/90 days, current month or a bounded custom range.
- CSV export and verified SQLite backup/restore, with separate Save and Share actions.
- Persistent system/light/dark appearance, accessible labels and scalable text.

Rest days and unknown history are not failures. Statistics preserve units, original snapshots and explicit denominators. There are no streaks, rankings, predictions or automated recommendations.

## Real screenshots

Captured from the isolated Android QA release using fictional records, not the personal application. The visible DEMO banner identifies that sandbox. Device font preferences are respected. Screenshots are not a claim of full accessibility certification.

<p>
<img src="docs/screenshots/today.png" width="170" alt="Today: grouped daily habits" />
<img src="docs/screenshots/history.png" width="170" alt="History: monthly calendar and selected day" />
<img src="docs/screenshots/statistics.png" width="170" alt="Statistics: descriptive indicators and chart" />
<img src="docs/screenshots/management.png" width="170" alt="Management: contextual habit actions" />
<img src="docs/screenshots/settings.png" width="170" alt="Settings: appearance and local data tools" />
<img src="docs/screenshots/unit-selector.png" width="170" alt="Quantity unit selector: grouped units and search" />
</p>

The screenshots are a static product demonstration. No hosted service or fabricated interactive demo is provided.

## Stack and architecture

React Native 0.88.1 · React 19.3 · TypeScript 6 · Expo SDK 58 / Expo 58.1.0 · Expo Router · expo-sqlite · react-native-svg · Feather icons.

```mermaid
flowchart LR
    R[Expo Router routes] --> S[Screens and components]
    S --> H[Hooks: loading, errors, refresh]
    H --> Q[Repositories: parameterized SQL]
    Q --> A[Serialized data access]
    A --> DB[(Local SQLite)]
    H --> F[Explicit CSV and backup actions]
    F --> L[Native file picker or share sheet]
```

Business schema **7** uses categories, habits, entries, schedule validity and inactivity intervals. Integer thousandths represent quantities; seconds represent durations. Local civil dates and UTC timestamps have separate meanings. Foreign keys, unique habit/date entries, incremental migrations, transactions and historical snapshots protect data. The legacy activities table is retained, not converted or deleted.

The app works locally after installation. Backup API snapshots avoid copying an open WAL database. Restore validates an isolated candidate, creates a verified preventive copy and coordinates connection replacement/recovery. Preferences are stored separately from business backups. See the [schema and recovery diagrams](docs/ARCHITECTURE.md).

```text
src/app/           Routes and navigation
src/features/      Screens, shared UI, themes and charts
src/hooks/         Loading, operations and refresh coordination
src/data/          SQL, migrations, analytics and recovery
src/services/      Native/web storage and file boundaries
scripts/           Local builds, assets and isolated fixtures
tests/            Node SQLite and contract regression tests
assets/brand/      Editable identity sources
docs/             Architecture, testing and security
```

## Run locally

Use Node **24** and npm. Clone or download the source into any directory, then:

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npx.cmd expo-doctor
npx.cmd expo install --check
```

On other shells use `npm`/`npx` without `.cmd`. No credentials or private files are needed for these checks. Keep the lockfile; do not run forced audit fixes. The current suite contains **130 tests** (124 preserved and six unit/migration regressions). Tests use isolated SQLite fixtures, not personal data. The [quality workflow](.github/workflows/checks.yml) runs on pushes to main, pull requests targeting main and manual dispatch. The published [1.0.3 quality run](https://github.com/LuisEQuispe/personal-analytics/actions/runs/46341741233) passed all 124 tests, installation, types and lint. Actions records results for each published commit. See [Testing](docs/TESTING.md).

### Android

For local builds install Android Studio/JDK and the SDK components listed in [TESTING](docs/TESTING.md). Set `JAVA_HOME` and `ANDROID_HOME` for your machine if automatic detection fails. Committed scripts use relative paths/environment variables, portable environment configuration.

```powershell
$env:EXPO_PUBLIC_DEMO="0"
$env:PAA_INTERNAL_TEST="0"
# USB QA uses both flags set to 1; see TESTING.
# Standalone release, JavaScript and resources included:
npm.cmd run build:apk
```

USB development uses Metro. The release APK is generated at `.expo/apk/personal-analytics-normal-v1.0.4-release.apk`; APKs are intentionally not committed. The existing build helper targets Windows/ARM64 and preserves its local signing key. A new checkout can produce its own test-signed build, but **cannot update an existing installation without its compatible signing key**. Never clear storage or uninstall production to bypass a signature mismatch. Use another device/emulator or the isolated QA package.

Expo Go and web are supplementary. `npm.cmd run web` starts the preview; SQLite web needs the configured WASM and isolation headers. Browser and Android stores are independent. Native backup/restore acceptance requires Android.

### Reproducible evaluation data

```powershell
npm.cmd run demo:generate -- --end 2026-11-27 --seed 222 --habits 24
npm.cmd run demo:start
```

The first command creates a new, independent 90-day SQLite fixture under `.demo/`; it rejects overwrites. The second starts a DEMO development session with its own identity (it does not automatically import the CLI file). For isolated native QA use `PAA_INTERNAL_TEST=1` together with `EXPO_PUBLIC_DEMO=1`; follow [TESTING](docs/TESTING.md). Production excludes the generator and exposes no mode selector. Never restore test data into a personal database.

## Security and limitations

- No automatic network transmission, telemetry, login, synchronization or general storage permission.
- Backups contain private data **without application-level encryption**. Keep them in trusted locations. Restore replaces current records and requires confirmation and a preventive snapshot.
- CSV uses UTF-8/BOM, comma delimiters and formula-prefix mitigation. In Excel use **Data → From Text/CSV**, UTF-8 and comma.
- The current audit flags three moderate dependency records for one transitive minimatch advisory in Expo fingerprint tooling. Fingerprint's documented default does not enable the vulnerable optimization path; these packages are absent from the inspected normal bundle. No compatible official resolution was identified. Details and sources: [security assessment](SECURITY.md).
- Complete TalkBack navigation, enlarged-text coverage, all SAF providers and arbitrary physical interruptions are not certified. Node tests and bundling do not substitute for device acceptance.

## Documentation

[Product](docs/PRODUCT.md) · [Architecture](docs/ARCHITECTURE.md) · [Testing](docs/TESTING.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Third-party notices](docs/THIRD_PARTY_NOTICES.md)

## License

[MIT](LICENSE) © 2026 LuisEQuispe for original contributions. Third-party components retain their own licenses; see [Third-party notices](docs/THIRD_PARTY_NOTICES.md), including the preserved Expo template attribution.

Maintenance changes: [CHANGELOG](CHANGELOG.md).
