import { spawnSync } from 'node:child_process';
// Works in PowerShell, cmd.exe and Unix shells. Never connects to auth-service's database.
const child = spawnSync(process.execPath, ['--test', 'test/integration.test.js'], {
  stdio: 'inherit', env: { ...process.env, CATALOG_INTEGRATION: '1' },
});
process.exit(child.status ?? 1);
