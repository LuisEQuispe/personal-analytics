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

## Reporting

Use a hosting platform's private security reporting feature if available. Do not disclose credentials, personal records or exploitable private details in public issues. No dedicated response channel or response-time commitment is provided.
