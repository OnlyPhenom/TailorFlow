// US-6.7: cancel an order. Each test adds its own customers (phones
// 0300563xxxx) and orders, so the tests don't depend on each other or on
// other test files.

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
  const type = await pool.query("INSERT INTO garment_type (type_name) VALUES ('Cancel Kurta') RETURNING garment_type_id");
  garmentTypeId = type.rows[0].garment_type_id;
  const worker = await pool.query(
    "INSERT INTO worker (name, phone, role) VALUES ('Cancel Stitcher', '03005639001', 'stitcher') RETURNING worker_id",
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
    [name, `0300563${String(phoneSuffix).padStart(4, '0')}`],
  );
  return rows[0].customer_id;
}

// Books an order with one garment, then moves it to `status` the way the
// app does: garments for cutting, stitching and ready, cancel from booked,
// deliver from ready once paid.
async function addOrder(customerId, { status = 'booked', payment = 'unpaid' } = {}) {
  const { rows } = await pool.query(
    `CALL sp_create_order($1::int, 'new', NULL, CURRENT_DATE, CURRENT_DATE + 5, 3000, $2::varchar,
                          '[{"fabric_type": "Lawn", "color": "White"}]'::jsonb, $3::jsonb, NULL)`,
    [customerId, status === 'delivered' ? 'paid' : payment, JSON.stringify([{ garment_type_id: garmentTypeId, fabric_index: 0 }])],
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

const cancel = (orderId) => call('PATCH', `/api/orders/${orderId}`, { status: 'cancelled' });

async function saved(orderId) {
  const { rows } = await pool.query('SELECT status, payment_status FROM orders WHERE order_id = $1', [orderId]);
  return rows[0];
}

test('a booked order can be cancelled; only its status changes', async () => {
  const customerId = await newCustomer('Cancel Booked');
  const orderId = await addOrder(customerId, { payment: 'advance' });
  const before = await call('GET', `/api/orders/${orderId}`);
  assert.deepEqual(before.body.actions.cancel, { allowed: true });

  const reply = await cancel(orderId);
  assert.equal(reply.status, 200, reply.body.error);
  assert.deepEqual(reply.body, { order_id: orderId, status: 'cancelled' });
  assert.deepEqual(await saved(orderId), { status: 'cancelled', payment_status: 'advance' });

  // The order page now shows it as closed: nothing more can be done to it.
  const after = await call('GET', `/api/orders/${orderId}`);
  assert.equal(after.body.status, 'cancelled');
  for (const name of ['change_payment', 'edit', 'cancel', 'deliver']) {
    assert.deepEqual(after.body.actions[name], {
      allowed: false,
      reason: `Order ${orderId} is cancelled, so it can no longer be changed.`,
    });
  }
  // It leaves the open orders and the upcoming deliveries.
  const open = await call('GET', `/api/orders?status=open&q=${orderId}`);
  assert.equal(open.body.some((row) => row.order_id === orderId), false);
  const upcoming = await call('GET', '/api/orders/upcoming');
  assert.equal(upcoming.body.some((row) => row.order_id === orderId), false);
});

test('once cutting has started, cancelling is refused with a clear message', async () => {
  const customerId = await newCustomer('Cancel Started');
  for (const status of ['cutting', 'stitching', 'ready']) {
    const orderId = await addOrder(customerId, { status });
    const reply = await cancel(orderId);
    assert.equal(reply.status, 409, status);
    assert.equal(reply.body.error, `Order ${orderId} can't be cancelled because cutting has already started.`);
    assert.equal((await saved(orderId)).status, status);
    // The order page gives the same reason before anyone tries.
    const shown = await call('GET', `/api/orders/${orderId}`);
    assert.deepEqual(shown.body.actions.cancel, { allowed: false, reason: reply.body.error });
  }
});

test("a delivered or cancelled order can't be cancelled (or changed)", async () => {
  const customerId = await newCustomer('Cancel Closed');
  for (const status of ['delivered', 'cancelled']) {
    const orderId = await addOrder(customerId, { status, payment: 'advance' });
    const before = await saved(orderId);
    const reply = await cancel(orderId);
    assert.equal(reply.status, 409, status);
    assert.equal(reply.body.error, `Order ${orderId} is ${status}, so it can no longer be changed.`);
    const pay = await call('PATCH', `/api/orders/${orderId}`, { payment_status: 'unpaid' });
    assert.equal(pay.status, 409);
    assert.equal(pay.body.error, `Order ${orderId} is ${status}, so it can no longer be changed.`);
    assert.deepEqual(await saved(orderId), before);
  }
});

test('only "cancelled" (or "delivered", US-6.8) can be sent as a status, never together with a payment', async () => {
  const customerId = await newCustomer('Cancel Wrong');
  const orderId = await addOrder(customerId);

  for (const wrong of ['booked', 'cutting', 'stitching', 'ready', 'CANCELLED', 'canceled', '', null, 1, ['cancelled']]) {
    const reply = await call('PATCH', `/api/orders/${orderId}`, { status: wrong });
    assert.equal(reply.status, 400, JSON.stringify(wrong));
    assert.equal(reply.body.error, 'Status can only be set to "cancelled" or "delivered" here. The other statuses follow the garments.');
  }
  const both = await call('PATCH', `/api/orders/${orderId}`, { status: 'cancelled', payment_status: 'paid' });
  assert.equal(both.status, 400);
  assert.equal(both.body.error, 'Change one thing at a time: the status, the payment, or the delivery date and price.');
  assert.deepEqual(await saved(orderId), { status: 'booked', payment_status: 'unpaid' });

  const unknown = await cancel(999999999);
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, 'Order not found.');
  const badId = await cancel('abc');
  assert.equal(badId.status, 400);
  assert.equal(badId.body.error, 'Order id must be a positive whole number.');
});
