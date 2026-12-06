// US-6.6: update an order's payment status. Each test adds its own
// customers (phones 0300562xxxx) and orders, so the tests don't depend on
// each other or on other test files.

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
  const type = await pool.query("INSERT INTO garment_type (type_name) VALUES ('Payment Kurta') RETURNING garment_type_id");
  garmentTypeId = type.rows[0].garment_type_id;
  const worker = await pool.query(
    "INSERT INTO worker (name, phone, role) VALUES ('Payment Stitcher', '03005629001', 'stitcher') RETURNING worker_id",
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
    [name, `0300562${String(phoneSuffix).padStart(4, '0')}`],
  );
  return rows[0].customer_id;
}

// Books an order with one garment, then moves it to `status` the way the
// app will: garments for cutting, stitching and ready, cancel from booked,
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

const pay = (orderId, paymentStatus) => call('PATCH', `/api/orders/${orderId}`, { payment_status: paymentStatus });

async function saved(orderId) {
  const { rows } = await pool.query('SELECT payment_status, status FROM orders WHERE order_id = $1', [orderId]);
  return rows[0];
}

test('an open order can be set to unpaid, advance or paid, at any stage', async () => {
  const customerId = await newCustomer('Payment Open');
  for (const status of ['booked', 'cutting', 'stitching', 'ready']) {
    const orderId = await addOrder(customerId, { status });
    for (const payment of ['advance', 'paid', 'unpaid', 'paid']) {
      const reply = await pay(orderId, payment);
      assert.equal(reply.status, 200, `${status} → ${payment}: ${reply.body.error}`);
      assert.deepEqual(reply.body, { order_id: orderId, payment_status: payment });
      // Only the payment changes, not the order's status.
      assert.deepEqual(await saved(orderId), { payment_status: payment, status });
    }
  }
});

test('the new payment shows straight away on the order, with the actions that follow from it', async () => {
  const customerId = await newCustomer('Payment Shown');
  const orderId = await addOrder(customerId, { status: 'ready', payment: 'advance' });
  const before = await call('GET', `/api/orders/${orderId}`);
  assert.equal(before.body.payment_status, 'advance');
  assert.equal(before.body.actions.deliver.allowed, false);

  await pay(orderId, 'paid');
  const after = await call('GET', `/api/orders/${orderId}`);
  assert.equal(after.body.payment_status, 'paid');
  // Ready and paid: it can now be delivered.
  assert.deepEqual(after.body.actions.deliver, { allowed: true });

  // The order list shows it too.
  const listed = await call('GET', `/api/orders?q=${orderId}`);
  assert.equal(listed.body.find((row) => row.order_id === orderId).payment_status, 'paid');
});

test("a delivered or cancelled order's payment can't be changed", async () => {
  const customerId = await newCustomer('Payment Closed');
  const delivered = await addOrder(customerId, { status: 'delivered' });
  const cancelled = await addOrder(customerId, { status: 'cancelled', payment: 'advance' });

  for (const payment of ['unpaid', 'advance', 'paid']) {
    const reply = await pay(delivered, payment);
    assert.equal(reply.status, 409);
    assert.equal(reply.body.error, `Order ${delivered} is delivered, so it can no longer be changed.`);
  }
  const refused = await pay(cancelled, 'paid');
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, `Order ${cancelled} is cancelled, so it can no longer be changed.`);

  assert.deepEqual(await saved(delivered), { payment_status: 'paid', status: 'delivered' });
  assert.deepEqual(await saved(cancelled), { payment_status: 'advance', status: 'cancelled' });
});

test('the payment must be unpaid, advance or paid; an unknown order is 404 and a bad id 400', async () => {
  const customerId = await newCustomer('Payment Wrong');
  const orderId = await addOrder(customerId, { payment: 'advance' });

  for (const wrong of [null, '', 'PAID', 'refunded', 1, ['paid']]) {
    const reply = await pay(orderId, wrong);
    assert.equal(reply.status, 400, JSON.stringify(wrong));
    assert.equal(reply.body.error, 'Payment must be unpaid, advance or paid.');
  }
  // Nothing to change.
  for (const body of [undefined, {}, { payment_status: undefined }]) {
    const nothing = await call('PATCH', `/api/orders/${orderId}`, body);
    assert.equal(nothing.status, 400);
    assert.equal(nothing.body.error, 'Send what to change: payment_status, status ("cancelled" or "delivered"), or delivery_date and total_price.');
  }
  assert.equal((await saved(orderId)).payment_status, 'advance');

  const unknown = await pay(999999999, 'paid');
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, 'Order not found.');
  const badId = await pay('abc', 'paid');
  assert.equal(badId.status, 400);
  assert.equal(badId.body.error, 'Order id must be a positive whole number.');
});
