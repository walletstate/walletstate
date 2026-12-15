import { execSync } from 'node:child_process';

// Stops the stack the setup started; E2E_KEEP=1 leaves it running for debugging.
export default function teardown(): void {
  if (process.env['E2E_BASE_URL'] || process.env['E2E_KEEP']) return;
  execSync('docker compose down', { cwd: '..', stdio: 'inherit' });
}
