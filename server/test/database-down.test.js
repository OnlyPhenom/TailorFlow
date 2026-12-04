// US-0.3, criterion 3: if the database is down, the API answers with a
// clear 503 message instead of crashing.

import './env.js';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { startApp } from './helpers.js';

// Point the pool at a port where nothing is listening, before db.js loads.
process.env.PGHOST = '127.0.0.1';
process.env.PGPORT = '1';

const { createApp } = await import('../src/app.js');
const { pool } = await import('../src/db.js');

let app;
before(async () => {
  app = await startApp(createApp);
});
after(async () => {
  await app.close();
  await pool.end();
});

test('with the database unreachable, /api/health answers 503 with a clear message', async () => {
  const res = await fetch(app.url('/api/health'));
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.error, "Can't reach the database. Check server/.env and that PostgreSQL is running.");
});

test('the API keeps running and answers the next request too', async () => {
  const res = await fetch(app.url('/api/health'));
  assert.equal(res.status, 503);
});
