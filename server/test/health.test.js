// US-0.3, criterion 1: GET /api/health returns the database name and today's date.

import './env.js';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { startApp } from './helpers.js';

let app;
before(async () => {
  app = await startApp(createApp);
});
after(async () => {
  await app.close();
  await pool.end();
});

test("GET /api/health returns the database name and today's date", async () => {
  const res = await fetch(app.url('/api/health'));
  assert.equal(res.status, 200);

  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.database, process.env.PGDATABASE);

  const { rows } = await pool.query("SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS today");
  assert.equal(body.today, rows[0].today);
});

test('an unknown API route answers 404 with a JSON message', async () => {
  const res = await fetch(app.url('/api/no-such-route'));
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.match(body.error, /There is no API route for GET \/api\/no-such-route/);
});

test('a request body that is not valid JSON answers 400', async () => {
  const res = await fetch(app.url('/api/health'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{ not json',
  });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'The request body is not valid JSON.');
});
