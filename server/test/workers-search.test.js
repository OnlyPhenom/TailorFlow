// US-5.2: search workers by name or phone, filter by role and availability,
// and count the garments each one is working on now. The tests add their
// own workers (phones 0300666xxxx, names ending in "Searchtest"), so other
// test files adding workers at the same time don't change the results.

import './env.js';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { startApp } from './helpers.js';

let app;
const ids = {};

before(async () => {
  app = await startApp(createApp);
  for (const [name, phone, role, available] of [
    ['Qasim Searchtest', '03006660001', 'cutter', true],
    ['Qadir Searchtest', '03006660002', 'stitcher', true],
    ['Saleem Searchtest', '03006660003', 'stitcher', false],
  ]) {
    const { rows } = await pool.query(
      'INSERT INTO worker (name, phone, role, available) VALUES ($1, $2, $3, $4) RETURNING worker_id',
      [name, phone, role, available],
    );
    ids[name.split(' ')[0]] = rows[0].worker_id;
  }
});
after(async () => {
  await app.close();
  await pool.end();
});

async function search(params) {
  const res = await fetch(app.url(`/api/workers?${new URLSearchParams(params)}`));
  return { status: res.status, body: await res.json() };
}

// Only the names, which is what most tests compare.
async function names(params) {
  const { status, body } = await search(params);
  assert.equal(status, 200);
  return body.map((w) => w.name);
}

const ALL_THREE = ['Qadir Searchtest', 'Qasim Searchtest', 'Saleem Searchtest'];

test('searches names by any part, ignoring capitals, in name order', async () => {
  assert.deepEqual(await names({ q: 'searchTEST' }), ALL_THREE);
  assert.deepEqual(await names({ q: 'IR SEARCH' }), ['Qadir Searchtest']);
  assert.deepEqual(await names({ q: '  qasim searchtest  ' }), ['Qasim Searchtest']);
});

test('digits, spaces and dashes search phone numbers instead', async () => {
  assert.deepEqual(await names({ q: '0300-666 000' }), ALL_THREE);
  assert.deepEqual(await names({ q: '6660002' }), ['Qadir Searchtest']);
  assert.deepEqual(await names({ q: '03006660009' }), []);
});

test('filters by role, capitals ignored', async () => {
  assert.deepEqual(await names({ q: 'searchtest', role: 'Stitcher' }), ['Qadir Searchtest', 'Saleem Searchtest']);
  assert.deepEqual(await names({ q: 'searchtest', role: 'cutter' }), ['Qasim Searchtest']);
  assert.deepEqual(await names({ q: 'searchtest', role: 'finisher' }), []);
});

test('filters by availability, alone or with the role', async () => {
  assert.deepEqual(await names({ q: 'searchtest', available: 'false' }), ['Saleem Searchtest']);
  assert.deepEqual(await names({ q: 'searchtest', available: 'true' }), ['Qadir Searchtest', 'Qasim Searchtest']);
  assert.deepEqual(await names({ q: 'searchtest', role: 'stitcher', available: 'true' }), ['Qadir Searchtest']);
  // Empty filters mean any.
  assert.deepEqual(await names({ q: 'searchtest', role: '', available: '' }), ALL_THREE);
});

test('with nothing given, every worker is listed by name, with the filters still working', async () => {
  const everyone = await names({});
  for (const name of [...ALL_THREE, 'Rashid', 'Nadeem']) assert.ok(everyone.includes(name), name);
  const lower = everyone.map((n) => n.toLowerCase());
  assert.deepEqual(lower, [...lower].sort());

  const unavailable = await search({ available: 'false' });
  assert.ok(unavailable.body.every((w) => w.available === false));
  assert.ok(unavailable.body.some((w) => w.name === 'Nadeem'));
});

test('% and _ are searched for as themselves', async () => {
  assert.deepEqual(await names({ q: '%' }), []);
  assert.deepEqual(await names({ q: '_' }), []);
});

test('a wrong role, availability or search is refused with a message', async () => {
  const role = await search({ role: 'tailor' });
  assert.equal(role.status, 400);
  assert.equal(role.body.error, 'Role must be cutter, stitcher, embroiderer or finisher.');

  const available = await search({ available: 'maybe' });
  assert.equal(available.status, 400);
  assert.equal(available.body.error, 'Available must be true or false.');

  const long = await search({ q: 'x'.repeat(101) });
  assert.equal(long.status, 400);
  assert.equal(long.body.error, 'Search must be at most 100 characters.');

  const twice = await fetch(app.url('/api/workers?q=a&q=b'));
  assert.equal(twice.status, 400);
  assert.deepEqual(await twice.json(), { error: 'Search must be text.' });
});

// An order for a new customer, with one garment per worker id given.
let customerPhone = 0;
async function orderFor(workerIds) {
  customerPhone += 1;
  const customer = await pool.query(
    "INSERT INTO customer (name, phone, address) VALUES ('Search Test', $1, 'Test address') RETURNING customer_id",
    [`030066690${String(customerPhone).padStart(2, '0')}`],
  );
  const type = await pool.query('SELECT min(garment_type_id) AS id FROM garment_type');
  const inAWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const order = await pool.query('CALL sp_create_order($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL)', [
    customer.rows[0].customer_id,
    'new',
    null,
    null,
    inAWeek,
    1000,
    'unpaid',
    JSON.stringify([{ fabric_type: 'Lawn', color: 'White' }]),
    JSON.stringify(workerIds.map((workerId) => ({ garment_type_id: type.rows[0].id, fabric_index: 0, worker_id: workerId }))),
  ]);
  const orderId = order.rows[0].p_order_id;
  const garments = await pool.query(
    `SELECT g.garment_id FROM garment g JOIN fabric f ON f.fabric_id = g.fabric_id
     WHERE f.order_id = $1 ORDER BY g.garment_id`,
    [orderId],
  );
  return { orderId, garmentIds: garments.rows.map((r) => r.garment_id) };
}

async function current() {
  const { body } = await search({ q: 'searchtest' });
  return Object.fromEntries(body.map((w) => [w.name.split(' ')[0], w.current_garments]));
}

test('each worker shows how many garments they are working on now: not completed, on an open order', async () => {
  assert.deepEqual(await current(), { Qadir: 0, Qasim: 0, Saleem: 0 });

  const open = await orderFor([ids.Qasim, ids.Qasim, ids.Qadir]);
  assert.deepEqual(await current(), { Qadir: 1, Qasim: 2, Saleem: 0 });

  // Work on a garment moves on: still counted until it is completed.
  await pool.query("UPDATE garment SET status = 'cutting' WHERE garment_id = $1", [open.garmentIds[0]]);
  assert.deepEqual(await current(), { Qadir: 1, Qasim: 2, Saleem: 0 });
  await pool.query("UPDATE garment SET status = 'completed' WHERE garment_id = $1", [open.garmentIds[0]]);
  assert.deepEqual(await current(), { Qadir: 1, Qasim: 1, Saleem: 0 });

  // A cancelled order's garments are no longer work to do.
  const cancelled = await orderFor([ids.Qadir]);
  assert.deepEqual(await current(), { Qadir: 2, Qasim: 1, Saleem: 0 });
  await pool.query("UPDATE orders SET status = 'cancelled' WHERE order_id = $1", [cancelled.orderId]);
  assert.deepEqual(await current(), { Qadir: 1, Qasim: 1, Saleem: 0 });
});

test('the sample workers show their current garments', async () => {
  const { body } = await search({ q: '0300-00002' });
  const counts = Object.fromEntries(body.map((w) => [w.name, w.current_garments]));
  // Rashid has 4 garments, but 3 are completed; Nadeem's only one was delivered.
  assert.deepEqual(counts, { Akram: 1, Imran: 3, Nadeem: 0, Rashid: 1, Zubair: 2 });
});
