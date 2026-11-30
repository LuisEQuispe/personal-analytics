import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32') throw new Error('Asset generation uses Windows System.Drawing; the editable sources are SVG.');
// Execute our local code as a command, without changing the PowerShell policy.
const result = spawnSync('powershell.exe', ['-NoProfile', '-Command',
  '& ([scriptblock]::Create((Get-Content -LiteralPath scripts/generate-brand.ps1 -Raw)))',
], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
