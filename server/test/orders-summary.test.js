// US-8.1: the Home screen's counts. Each test adds its own customers
// (phones 0300569xxxx) and orders. Other test files add and change orders
// in the same database at the same time, so the counts are compared with
// the order list read just before and just after them.

import './env.js';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { startApp } from './helpers.js';

let app;
let garmentTypeId;
let workerId;

before(async () => {
  app = await startApp(createApp);
  const type = await pool.query("INSERT INTO garment_type (type_name) VALUES ('Summary Kurta') RETURNING garment_type_id");
  garmentTypeId = type.rows[0].garment_type_id;
  const worker = await pool.query(
    "INSERT INTO worker (name, phone, role) VALUES ('Summary Stitcher', '03005699999', 'stitcher') RETURNING worker_id",
  );
  workerId = worker.rows[0].worker_id;
});
after(async () => {
  await app.close();
  await pool.end();
});

let phoneSuffix = 0;
async function newCustomer(name) {
  phoneSuffix += 1;
  const { rows } = await pool.query(
    "INSERT INTO customer (name, phone, address) VALUES ($1, $2, 'Test address') RETURNING customer_id",
    [name, `0300569${String(phoneSuffix).padStart(4, '0')}`],
  );
  return rows[0].customer_id;
}

// Books an order delivering `due` days from today (negative: in the past),
// then moves it to `status` the way the app does.
async function addOrder(customerId, { due, status = 'booked' }) {
  const { rows } = await pool.query(
    `CALL sp_create_order($1::int, 'new', NULL, CURRENT_DATE - 20, CURRENT_DATE + $2::int, 3000, $3::varchar,
                          '[{"fabric_type": "Lawn", "color": "White"}]'::jsonb, $4::jsonb, NULL)`,
    [customerId, due, 'paid', JSON.stringify([{ garment_type_id: garmentTypeId, fabric_index: 0 }])],
  );
  const orderId = rows[0].p_order_id;
  if (status !== 'booked' && status !== 'cancelled') {
    await pool.query(
      `UPDATE garment SET worker_id = $1, status = 'completed'
       WHERE  fabric_id IN (SELECT fabric_id FROM fabric WHERE order_id = $2)`,
      [workerId, orderId],
    );
  }
  if (status === 'delivered' || status === 'cancelled') {
    await pool.query('UPDATE orders SET status = $1 WHERE order_id = $2', [status, orderId]);
  }
  return orderId;
}

async function get(path) {
  const res = await fetch(app.url(path));
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  return body;
}

// Each count and the order list filter its tile opens.
const TILES = [
  ['due_today', '/api/orders?due=today'],
  ['due_this_week', '/api/orders?due=week'],
  ['overdue', '/api/orders?due=overdue'],
  ['ready', '/api/orders?status=ready'],
];

async function lists() {
  const result = {};
  for (const [key, path] of TILES) result[key] = (await get(path)).map((order) => order.order_id);
  return result;
}

const lengths = (listed) => Object.fromEntries(Object.entries(listed).map(([key, ids]) => [key, ids.length]));

// The summary, with the lists it should match. Other test files add orders
// and close them again within milliseconds, so an order can be counted by
// the summary yet be in neither list read around it. Read again until the
// lists did not change and the counts match them; a summary that is really
// wrong never matches, and the last reading is returned for the assertion
// to show the difference.
async function summaryWithLists() {
  let reading;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const before = await lists();
    const summary = await get('/api/orders/summary');
    const after = await lists();
    reading = { summary, listed: after };
    const steady = JSON.stringify(before) === JSON.stringify(after);
    if (steady && JSON.stringify(summary) === JSON.stringify(lengths(after))) return reading;
  }
  return reading;
}

test('each count is the number of orders its filter lists, and the orders added here are among them', async () => {
  const customerId = await newCustomer('Summary Counts');
  const today = await addOrder(customerId, { due: 0 });
  const inSeven = await addOrder(customerId, { due: 7 });
  const inEight = await addOrder(customerId, { due: 8 });
  const late = await addOrder(customerId, { due: -3 });
  const readyLate = await addOrder(customerId, { due: -1, status: 'ready' });
  const readySoon = await addOrder(customerId, { due: 2, status: 'ready' });
  // Closed orders count nowhere, however soon or late they were due.
  const deliveredToday = await addOrder(customerId, { due: 0, status: 'delivered' });
  const deliveredLate = await addOrder(customerId, { due: -2, status: 'delivered' });
  const cancelledToday = await addOrder(customerId, { due: 0, status: 'cancelled' });
  const cancelledLate = await addOrder(customerId, { due: -2, status: 'cancelled' });
  const mine = [today, inSeven, inEight, late, readyLate, readySoon, deliveredToday, deliveredLate, cancelledToday, cancelledLate];

  const { summary, listed } = await summaryWithLists();
  assert.deepEqual(Object.keys(summary), ['due_today', 'due_this_week', 'overdue', 'ready']);
  assert.deepEqual(summary, lengths(listed));

  const mineIn = (key) => listed[key].filter((orderId) => mine.includes(orderId)).sort((a, b) => a - b);
  assert.deepEqual(mineIn('due_today'), [today]);
  // This week is today and the next 7 days: not 8, and not overdue ones.
  assert.deepEqual(mineIn('due_this_week'), [today, inSeven, readySoon]);
  assert.deepEqual(mineIn('overdue'), [late, readyLate]);
  assert.deepEqual(mineIn('ready'), [readyLate, readySoon]);
});

test('an order leaves the counts once it is delivered or cancelled', async () => {
  const customerId = await newCustomer('Summary Closing');
  const ready = await addOrder(customerId, { due: 0, status: 'ready' });
  const booked = await addOrder(customerId, { due: -1 });

  const first = await summaryWithLists();
  assert.deepEqual(first.summary, lengths(first.listed));
  assert.ok(first.listed.due_today.includes(ready));
  assert.ok(first.listed.ready.includes(ready));
  assert.ok(first.listed.overdue.includes(booked));

  const delivered = await fetch(app.url(`/api/orders/${ready}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'delivered' }),
  });
  assert.equal(delivered.status, 200);
  const cancelled = await fetch(app.url(`/api/orders/${booked}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'cancelled' }),
  });
  assert.equal(cancelled.status, 200);

  const second = await summaryWithLists();
  assert.deepEqual(second.summary, lengths(second.listed));
  for (const ids of Object.values(second.listed)) {
    assert.equal(ids.includes(ready), false);
    assert.equal(ids.includes(booked), false);
  }
});

test('the counts are whole numbers, not text', async () => {
  const summary = await get('/api/orders/summary');
  for (const value of Object.values(summary)) assert.ok(Number.isInteger(value) && value >= 0, String(value));
});
