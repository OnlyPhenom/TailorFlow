// US-0.3, criterion 2: database settings come from server/.env, and
// .env.example has no real values.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('.env.example lists every setting, with a placeholder password', async () => {
  const example = await read('../.env.example');
  for (const key of ['PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD', 'PORT', 'CLIENT_ORIGIN']) {
    assert.match(example, new RegExp(`^${key}=`, 'm'), `${key} is missing`);
  }
  assert.match(example, /^PGPASSWORD=your-postgres-password$/m);
});

test('.env is ignored by Git, so the real password is never committed', async () => {
  const gitignore = await read('../../.gitignore');
  assert.match(gitignore, /^\.env$/m);
});

test('db.js loads its settings from .env', async () => {
  const db = await read('../src/db.js');
  assert.match(db, /dotenv\.config\(/);
});
