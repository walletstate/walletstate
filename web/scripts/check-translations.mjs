#!/usr/bin/env node
// Every message in the code has a Ukrainian translation with the same placeholders, and no translation is stale.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ws-i18n-'));
try {
  execFileSync('npx', ['ng', 'extract-i18n', '--format=json', `--output-path=${dir}`], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const source = JSON.parse(readFileSync(join(dir, 'messages.json'), 'utf8')).translations;
  const uk = JSON.parse(readFileSync('src/locale/messages.uk.json', 'utf8')).translations;
  const placeholders = (text) => [...text.matchAll(/\{\$[A-Za-z0-9_]+\}/g)].map((m) => m[0]).sort();

  const problems = [
    ...Object.keys(source)
      .filter((id) => !(id in uk))
      .map((id) => `missing: ${id} "${source[id].trim()}"`),
    ...Object.keys(uk)
      .filter((id) => !(id in source))
      .map((id) => `stale: ${id}`),
    ...Object.keys(source)
      .filter((id) => id in uk && placeholders(source[id]).join() !== placeholders(uk[id]).join())
      .map((id) => `placeholders differ: ${id}`),
  ];
  for (const p of problems) console.log(p);
  console.log(
    problems.length
      ? `src/locale/messages.uk.json: ${problems.length} problem(s)`
      : 'translations ok',
  );
  process.exitCode = problems.length ? 1 : 0;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
