// US-6.9: change an open order's delivery date and price. Each test adds
// its own customers (phones 0300565xxxx) and orders, so the tests don't
// depend on each other or on other test files.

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
  const type = await pool.query("INSERT INTO garment_type (type_name) VALUES ('Edit Kurta') RETURNING garment_type_id");
  garmentTypeId = type.rows[0].garment_type_id;
  const worker = await pool.query(
    "INSERT INTO worker (name, phone, role) VALUES ('Edit Stitcher', '03005659001', 'stitcher') RETURNING worker_id",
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
    [name, `0300565${String(phoneSuffix).padStart(4, '0')}`],
  );
  return rows[0].customer_id;
}

// A date `days` from today, as YYYY-MM-DD (the database's today).
async function day(days) {
  const { rows } = await pool.query("SELECT to_char(CURRENT_DATE + $1::int, 'YYYY-MM-DD') AS d", [days]);
  return rows[0].d;
}

// Books an order (booked `ordered` days from today, due 5 days later, Rs
// 3000) with one garment, then moves it to `status` the way the app does.
async function addOrder(customerId, { status = 'booked', ordered = 0 } = {}) {
  const { rows } = await pool.query(
    `CALL sp_create_order($1::int, 'new', NULL, CURRENT_DATE + $2::int, CURRENT_DATE + $2::int + 5, 3000, $3::varchar,
                          '[{"fabric_type": "Lawn", "color": "White"}]'::jsonb, $4::jsonb, NULL)`,
    [customerId, ordered, status === 'delivered' ? 'paid' : 'advance', JSON.stringify([{ garment_type_id: garmentTypeId, fabric_index: 0 }])],
  );
  const orderId = rows[0].p_order_id;
  const work = { cutting: 'cutting', stitching: 'stitching', ready: 'completed', delivered: 'completed' }[status];
  if (work) {
    await pool.query(
      `UPDATE garment SET worker_id = $1, status = $2
       WHERE  fabric_id IN (SELECT fabric_id FROM fabric WHERE order_id = $3)`,
      [workerId, work, orderId],
    );
  }
  if (status === 'cancelled' || status === 'delivered') {
    await pool.query('UPDATE orders SET status = $1 WHERE order_id = $2', [status, orderId]);
  }
  return orderId;
}

async function call(method, path, body) {
  const res = await fetch(app.url(path), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const change = (orderId, body) => call('PATCH', `/api/orders/${orderId}`, body);

async function saved(orderId) {
  const { rows } = await pool.query(
    `SELECT to_char(order_date, 'YYYY-MM-DD') AS order_date, to_char(delivery_date, 'YYYY-MM-DD') AS delivery_date,
            total_price::float AS total_price, status, payment_status
     FROM   orders WHERE order_id = $1`,
    [orderId],
  );
  return rows[0];
}

test('an open order can have its delivery date, its price, or both changed, at any stage', async () => {
  const customerId = await newCustomer('Edit Open');
  const today = await day(0);
  for (const status of ['booked', 'cutting', 'stitching', 'ready']) {
    const orderId = await addOrder(customerId, { status });

    const later = await day(12);
    const dateOnly = await change(orderId, { delivery_date: later });
    assert.equal(dateOnly.status, 200, `${status}: ${dateOnly.body.error}`);
    assert.deepEqual(dateOnly.body, { order_id: orderId, order_date: today, delivery_date: later, total_price: 3000 });

    const priceOnly = await change(orderId, { total_price: 4250.5 });
    assert.equal(priceOnly.status, 200, priceOnly.body.error);
    assert.deepEqual(priceOnly.body, { order_id: orderId, order_date: today, delivery_date: later, total_price: 4250.5 });

    // The price can be typed as text, as on New order, and can be 0.
    const both = await change(orderId, { delivery_date: today, total_price: '0' });
    assert.equal(both.status, 200, both.body.error);
    assert.deepEqual(both.body, { order_id: orderId, order_date: today, delivery_date: today, total_price: 0 });

    // Nothing else about the order changes.
    assert.deepEqual(await saved(orderId), {
      order_date: today,
      delivery_date: today,
      total_price: 0,
      status,
      payment_status: 'advance',
    });
  }
});

test('the new date and price show straight away, with the days left worked out again', async () => {
  const customerId = await newCustomer('Edit Shown');
  // Booked 10 days ago, so a date in the past can still be on or after it.
  const orderId = await addOrder(customerId, { ordered: -10 });
  await change(orderId, { delivery_date: await day(-2), total_price: 7800 });

  const shown = await call('GET', `/api/orders/${orderId}`);
  assert.equal(shown.body.delivery_date, await day(-2));
  assert.equal(shown.body.total_price, 7800);
  assert.equal(shown.body.days_left, -2);
  assert.equal(shown.body.overdue, true);
  const listed = await call('GET', `/api/orders?q=${orderId}`);
  const row = listed.body.find((order) => order.order_id === orderId);
  assert.equal(row.total_price, 7800);
  assert.equal(row.overdue, true);
  const upcoming = await call('GET', '/api/orders/upcoming');
  assert.equal(upcoming.body.find((order) => order.order_id === orderId).days_left, -2);
});

test("the delivery date can't be before the order date", async () => {
  const customerId = await newCustomer('Edit Dates');
  const orderId = await addOrder(customerId, { ordered: -3 });
  const before = await saved(orderId);

  for (const days of [-4, -30]) {
    const reply = await change(orderId, { delivery_date: await day(days), total_price: 5000 });
    assert.equal(reply.status, 400);
    assert.equal(reply.body.error, 'The delivery date must be on or after the order date.');
  }
  // Nothing was saved, the price included.
  assert.deepEqual(await saved(orderId), before);
  // The order date itself is fine.
  assert.equal((await change(orderId, { delivery_date: await day(-3) })).status, 200);

  for (const [wrong, message] of [
    [null, 'Delivery date is required.'],
    ['', 'Delivery date is required.'],
    ['2026-02-30', 'Delivery date must be a date like 2026-12-10.'],
    ['10/12/2026', 'Delivery date must be a date like 2026-12-10.'],
    [20261210, 'Delivery date must be a date like 2026-12-10.'],
  ]) {
    const reply = await change(orderId, { delivery_date: wrong });
    assert.equal(reply.status, 400, JSON.stringify(wrong));
    assert.equal(reply.body.error, message);
  }
});

test('the price must be 0 or more, with at most 2 decimals', async () => {
  const customerId = await newCustomer('Edit Price');
  const orderId = await addOrder(customerId);
  for (const [wrong, message] of [
    [-1, "The price can't be negative."],
    ['-250', "The price can't be negative."],
    [null, 'Enter the price.'],
    ['  ', 'Enter the price.'],
    ['abc', 'The price must be a number, like 4500.'],
    ['4,500', 'The price must be a number, like 4500.'],
    [12.345, 'The price can have at most 2 decimal places.'],
    [100_000_000, 'The price must be less than 100,000,000.'],
  ]) {
    const reply = await change(orderId, { total_price: wrong });
    assert.equal(reply.status, 400, JSON.stringify(wrong));
    assert.equal(reply.body.error, message);
  }
  assert.equal((await saved(orderId)).total_price, 3000);
});

test("a delivered or cancelled order's date and price can't be changed", async () => {
  const customerId = await newCustomer('Edit Closed');
  for (const status of ['delivered', 'cancelled']) {
    const orderId = await addOrder(customerId, { status });
    const before = await saved(orderId);
    for (const body of [{ delivery_date: await day(9) }, { total_price: 100 }, { delivery_date: await day(9), total_price: 100 }]) {
      const reply = await change(orderId, body);
      assert.equal(reply.status, 409, `${status} ${JSON.stringify(body)}`);
      assert.equal(reply.body.error, `Order ${orderId} is ${status}, so it can no longer be changed.`);
    }
    assert.deepEqual(await saved(orderId), before);
    const shown = await call('GET', `/api/orders/${orderId}`);
    assert.deepEqual(shown.body.actions.edit, {
      allowed: false,
      reason: `Order ${orderId} is ${status}, so it can no longer be changed.`,
    });
  }
});

test('one thing at a time; an unknown order is 404 and a bad id 400', async () => {
  const customerId = await newCustomer('Edit Mixed');
  const orderId = await addOrder(customerId);
  const before = await saved(orderId);
  for (const body of [
    { total_price: 100, payment_status: 'paid' },
    { delivery_date: await day(9), status: 'cancelled' },
    { total_price: 100, status: 'cancelled', payment_status: 'paid' },
  ]) {
    const reply = await change(orderId, body);
    assert.equal(reply.status, 400, JSON.stringify(body));
    assert.equal(reply.body.error, 'Change one thing at a time: the status, the payment, or the delivery date and price.');
  }
  assert.deepEqual(await saved(orderId), before);

  const unknown = await change(999999999, { total_price: 100 });
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, 'Order not found.');
  const badId = await change('abc', { total_price: 100 });
  assert.equal(badId.status, 400);
  assert.equal(badId.body.error, 'Order id must be a positive whole number.');
});
