import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Only the child CLI receives demo mode. The user's terminal environment is unchanged.
const cli = fileURLToPath(new URL('../node_modules/expo/bin/cli', import.meta.url));
const result = spawnSync(process.execPath, [cli, 'start', '--go', ...process.argv.slice(2)], {
  stdio: 'inherit', env: { ...process.env, EXPO_PUBLIC_DEMO: '1', PAA_INTERNAL_TEST: '1' },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
