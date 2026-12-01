# Security and privacy

Personal Analytics stores business data locally in SQLite. It has no accounts, telemetry, synchronization or application server. Export and sharing require an explicit user action. Operating-system share targets and document providers are outside the application's trust boundary.

## Data protection

Backups contain private information without application-level encryption. Keep copies in trusted locations. Restore validates a temporary database, preserves a verified preventive snapshot and replaces the active generation only under serialized maintenance. Old generations are not automatically deleted. See [Architecture](docs/ARCHITECTURE.md) for the recovery contract.

CSV formula-prefix protection mitigates spreadsheet execution; reinterpreting or removing that prefix can undo the protection. Import with UTF-8 and comma delimiters. Never attach personal databases, exports, signing keys or private diagnostics to an issue or contribution.

## Known dependency advisory

The locked SDK 58 tree reports **three moderate package records for one advisory**, with no high or critical findings in the recorded clean-install audit:

`expo 58.1.0 → @expo/fingerprint 0.22.0 → minimatch 10.2.6`

[GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) concerns resource consumption from attacker-controlled patterns with optimizationLevel >= 2. [Expo's fingerprint options](https://github.com/expo/expo/blob/main/packages/@expo/fingerprint/src/Options.ts) document the default level 1 and do not expose that option. No exploitable path in this configuration was established. Fingerprint and minimatch were absent from the inspected normal Android bundle; the advisory still applies to the installed tooling dependency range.

The official [minimatch 11.0.1 fix](https://github.com/isaacs/minimatch/releases/tag/v11.0.1) is outside fingerprint's ^10.2.6 range. No official SDK 58-compatible resolution was identified. Keep the stable lockfile, avoid untrusted project configurations and reevaluate compatible upstream fixes. Do not use forced audit fixes or incompatible overrides. Package counts do not represent distinct vulnerabilities, and this review is not a guarantee against unknown issues.

## v1.0.4 publication security follow-up

On 2026-12-01 GitHub surfaced [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), classified critical in its reviewed database. The [maintainer advisory](https://github.com/moxystudio/node-cross-spawn/security/advisories/GHSA-ghv9-86vm-4v8m) describes command injection when untrusted arguments reach Windows batch files. This is Node development tooling through ESLint, Expo image/spawn utilities and the CLI debugger tree; cross-spawn is absent from the inspected normal Android source map. The Android application does not spawn these tools. This distinction does not dismiss the developer-machine risk.

Only the locked transitive cross-spawn entry changed, from 7.0.6 to **7.1.2**, within all existing ^7.0.6 ranges. No package.json dependency, Expo version, native library, business code or APK changed; no override or forced audit fix was used. The official fix starts at [7.1.0](https://github.com/moxystudio/node-cross-spawn/releases/tag/v7.1.0); [7.1.2](https://github.com/moxystudio/node-cross-spawn/releases/tag/v7.1.2) also corrects batch PATH handling needed by Windows tooling. Node >=8 and the existing subdependency ranges remain compatible. Windows npm.cmd/executable smoke checks passed. Types, lint, 130 tests and Doctor20/20 passed again. The fresh npm audit reports **three moderate records for the one minimatch advisory, zero high/critical**. No application rebuild is needed for a Node-only tool absent from its bundle. CI performs a fresh locked install for the published commit. Minimize untrusted command/configuration inputs and retain upstream monitoring; old installed development trees should be refreshed from the corrected lockfile.

## Reporting

Use a hosting platform's private security reporting feature if available. Do not disclose credentials, personal records or exploitable private details in public issues. No dedicated response channel or response-time commitment is provided.

## Build and automation boundaries

Native DEMO builds require EXPO_PUBLIC_DEMO=1 and PAA_INTERNAL_TEST=1 together and always use a separate Android package. Incomplete or contradictory flags fail closed. USB installation into production additionally requires explicit opt-in and a verified preventive backup; signature errors never trigger uninstallation or clearing data.

Quality checks run on main pushes, PRs targeting main and manual dispatch. CodeQL JavaScript/TypeScript analysis is configured separately for public repositories, with security-events write permission scoped to its job and SHA-pinned official actions. Configuration alone is not a clean security verdict; only completed remote runs establish analysis results. The previous published quality run passed 119 tests.

The SDK 58 registry and advisory were rechecked for 1.0.3: Expo 58.1.0 and fingerprint 0.22.0 still require the affected minimatch range. The recorded audit remains three moderate package records, no high/critical. No dependencies were upgraded.
