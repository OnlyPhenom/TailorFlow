// US-0.3, criterion 3: a database connection that drops while idle
// (for example when PostgreSQL restarts) must not crash the API.

import './env.js';

import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { after, test } from 'node:test';

import pg from 'pg';

import { pool } from '../src/db.js';

after(async () => {
  await pool.end();
});

test('the pool survives an idle connection being cut, and the next query works', async () => {
  // Open a connection and put it back in the pool, idle.
  const client = await pool.connect();
  const { rows } = await client.query('SELECT pg_backend_pid() AS pid');
  client.release();

  // Cut that connection from the server side, as a restart would.
  const killer = new pg.Client();
  await killer.connect();
  await killer.query('SELECT pg_terminate_backend($1)', [rows[0].pid]);
  await killer.end();
  await wait(300);

  // Without the pool's error listener, Node would have crashed by now.
  const result = await pool.query('SELECT 1 AS ok');
  assert.equal(result.rows[0].ok, 1);
});
