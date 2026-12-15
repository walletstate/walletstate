import { execSync } from 'node:child_process';

// Starts the compose stack unless E2E_BASE_URL points at one already running. The price scheduler is off:
// the tests start the jobs themselves, and the stack must not reach the NBU, CoinGecko or Inzhur.
export default function setup(): void {
  if (process.env['E2E_BASE_URL']) return;
  execSync('docker compose up -d --wait db server web', {
    cwd: '..',
    stdio: 'inherit',
    env: { ...process.env, MARKETDATA_SCHEDULER_ENABLED: 'false' },
  });
}
