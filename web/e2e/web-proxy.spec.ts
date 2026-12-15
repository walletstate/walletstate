import { execFileSync } from 'node:child_process';

import { expect, test } from '@playwright/test';

import { password, uniqueUser } from './helpers';

const register = () => ({ username: uniqueUser(), displayName: 'Тест Користувач', password });

test('the auth cookie is secure when the proxy in front says HTTPS', async ({ request }) => {
  const overHttps = await request.post('/api/auth/register', {
    data: register(),
    headers: { 'X-Forwarded-Proto': 'https' },
  });
  expect(overHttps.ok()).toBe(true);
  expect(overHttps.headers()['set-cookie']).toMatch(/;\s*Secure/i);

  const overHttp = await request.post('/api/auth/register', { data: register() });
  expect(overHttp.ok()).toBe(true);
  expect(overHttp.headers()['set-cookie']).not.toMatch(/;\s*Secure/i);
});

test('a body within the request limit of the server reaches it', async ({ request }) => {
  const response = await request.post('/api/imports/mappers/preview', {
    data: { sample: 'x'.repeat(2 * 1024 * 1024) },
  });
  expect(response.status()).toBe(401);
});

test('the secret of a webhook URL is not in the web log', async ({ request }) => {
  const secret = uniqueUser('secret');
  const marker = uniqueUser('marker');
  expect((await request.get(`/api/imports/hooks/${secret}`)).status()).toBe(200);
  await request.get(`/api/${marker}`);

  const log = () =>
    execFileSync('docker', ['compose', 'logs', '--no-color', 'web'], {
      cwd: '..',
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    });
  await expect.poll(log).toContain(marker);
  expect(log()).not.toContain(secret);
});
