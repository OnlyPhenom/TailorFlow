// US-6.8: deliver an order. Each test adds its own customers (phones
// 0300564xxxx) and orders, so the tests don't depend on each other or on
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
  const type = await pool.query("INSERT INTO garment_type (type_name) VALUES ('Deliver Kurta') RETURNING garment_type_id");
  garmentTypeId = type.rows[0].garment_type_id;
  const worker = await pool.query(
    "INSERT INTO worker (name, phone, role) VALUES ('Deliver Stitcher', '03005649001', 'stitcher') RETURNING worker_id",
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
    [name, `0300564${String(phoneSuffix).padStart(4, '0')}`],
  );
  return rows[0].customer_id;
}

// Books an order with one garment per entry of `garments` (each the
// garment's status, 'pending' meaning not started), then closes it as
// `closeAs` ('cancelled' or 'delivered') if given.
async function addOrder(customerId, { garments = ['completed'], payment = 'paid', closeAs } = {}) {
  const { rows } = await pool.query(
    `CALL sp_create_order($1::int, 'new', NULL, CURRENT_DATE, CURRENT_DATE + 5, 3000, $2::varchar,
                          '[{"fabric_type": "Lawn", "color": "White"}]'::jsonb, $3::jsonb, NULL)`,
    [customerId, payment, JSON.stringify(garments.map(() => ({ garment_type_id: garmentTypeId, fabric_index: 0 })))],
  );
  const orderId = rows[0].p_order_id;
  const ids = await pool.query(
    `SELECT g.garment_id FROM garment g JOIN fabric f ON f.fabric_id = g.fabric_id
     WHERE  f.order_id = $1 ORDER BY g.garment_id`,
    [orderId],
  );
  for (const [i, status] of garments.entries()) {
    if (status === 'pending') continue;
    await pool.query('UPDATE garment SET worker_id = $1, status = $2 WHERE garment_id = $3', [
      workerId,
      status,
      ids.rows[i].garment_id,
    ]);
  }
  if (closeAs) await pool.query('UPDATE orders SET status = $1 WHERE order_id = $2', [closeAs, orderId]);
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

const deliver = (orderId) => call('PATCH', `/api/orders/${orderId}`, { status: 'delivered' });

async function saved(orderId) {
  const { rows } = await pool.query('SELECT status, payment_status FROM orders WHERE order_id = $1', [orderId]);
  return rows[0];
}

test('a ready, paid order is delivered with all its garments, and is then closed', async () => {
  const customerId = await newCustomer('Deliver Ready');
  const orderId = await addOrder(customerId, { garments: ['completed', 'completed', 'completed'] });
  const before = await call('GET', `/api/orders/${orderId}`);
  assert.equal(before.body.status, 'ready');
  assert.deepEqual(before.body.actions.deliver, { allowed: true });

  const reply = await deliver(orderId);
  assert.equal(reply.status, 200, reply.body.error);
  assert.deepEqual(reply.body, { order_id: orderId, status: 'delivered' });
  assert.deepEqual(await saved(orderId), { status: 'delivered', payment_status: 'paid' });

  const after = await call('GET', `/api/orders/${orderId}`);
  assert.equal(after.body.status, 'delivered');
  assert.deepEqual(
    after.body.garments.map((garment) => garment.status),
    ['completed', 'completed', 'completed'],
  );
  for (const name of ['change_payment', 'edit', 'cancel', 'deliver']) {
    assert.deepEqual(after.body.actions[name], {
      allowed: false,
      reason: `Order ${orderId} is delivered, so it can no longer be changed.`,
    });
  }
  // Now it can be altered.
  assert.deepEqual(after.body.actions.new_alteration, { allowed: true });
  // It leaves the open orders and the upcoming deliveries.
  const open = await call('GET', `/api/orders?status=open&q=${orderId}`);
  assert.equal(open.body.some((row) => row.order_id === orderId), false);
  const upcoming = await call('GET', '/api/orders/upcoming');
  assert.equal(upcoming.body.some((row) => row.order_id === orderId), false);
});

test("until it's ready and paid, the refusal says everything that's missing", async () => {
  const customerId = await newCustomer('Deliver Missing');
  const cases = [
    [{ garments: ['pending'], payment: 'unpaid' }, "1 of 1 garment is not completed yet, and the payment isn't marked as paid"],
    [{ garments: ['completed'], payment: 'advance' }, "the payment isn't marked as paid"],
    [{ garments: ['completed'], payment: 'unpaid' }, "the payment isn't marked as paid"],
    [{ garments: ['cutting', 'stitching', 'pending'] }, '3 of 3 garments are not completed yet'],
    // Never part of an order: one garment still being stitched holds back the rest.
    [{ garments: ['completed', 'stitching', 'completed'] }, '1 of 3 garments is not completed yet'],
    [{ garments: ['completed', 'pending'], payment: 'advance' }, "1 of 2 garments is not completed yet, and the payment isn't marked as paid"],
  ];
  for (const [setup, missing] of cases) {
    const orderId = await addOrder(customerId, setup);
    const before = await saved(orderId);
    const reply = await deliver(orderId);
    const reason = `Order ${orderId} can't be delivered yet: ${missing}.`;
    assert.equal(reply.status, 409, JSON.stringify(setup));
    assert.equal(reply.body.error, reason);
    assert.deepEqual(await saved(orderId), before);
    // The order page gives the same reason before anyone tries.
    const shown = await call('GET', `/api/orders/${orderId}`);
    assert.deepEqual(shown.body.actions.deliver, { allowed: false, reason });
  }
});

test('the database refuses too, if the order changes after the check', async () => {
  // The trigger is the last word: the API's check reads the order first.
  const customerId = await newCustomer('Deliver Trigger');
  const orderId = await addOrder(customerId, { payment: 'advance' });
  await assert.rejects(pool.query("UPDATE orders SET status = 'delivered' WHERE order_id = $1", [orderId]), {
    message: `Order ${orderId} can't be delivered until the payment is marked as paid.`,
  });
  const notReady = await addOrder(customerId, { garments: ['completed', 'stitching'] });
  await assert.rejects(pool.query("UPDATE orders SET status = 'delivered' WHERE order_id = $1", [notReady]), {
    message: `Order ${notReady} can't be delivered until every garment is completed.`,
  });
});

test('a delivered order is locked: nothing about it or its garments can change', async () => {
  const customerId = await newCustomer('Deliver Locked');
  const orderId = await addOrder(customerId, { garments: ['completed', 'completed'] });
  assert.equal((await deliver(orderId)).status, 200);
  const locked = `Order ${orderId} is delivered, so it can no longer be changed.`;

  for (const body of [{ status: 'delivered' }, { status: 'cancelled' }, { payment_status: 'advance' }]) {
    const reply = await call('PATCH', `/api/orders/${orderId}`, body);
    assert.equal(reply.status, 409, JSON.stringify(body));
    assert.equal(reply.body.error, locked);
  }
  // Its garments can't be reopened either.
  await assert.rejects(
    pool.query(
      `UPDATE garment SET status = 'stitching'
       WHERE  fabric_id IN (SELECT fabric_id FROM fabric WHERE order_id = $1)`,
      [orderId],
    ),
    /can't be changed|can no longer be changed/,
  );
  assert.deepEqual(await saved(orderId), { status: 'delivered', payment_status: 'paid' });

  // A cancelled order can't be delivered.
  const cancelled = await addOrder(customerId, { garments: ['pending'], closeAs: 'cancelled' });
  const refused = await deliver(cancelled);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, `Order ${cancelled} is cancelled, so it can no longer be changed.`);
});

test('delivering an unknown order is 404 and a bad id 400', async () => {
  const unknown = await deliver(999999999);
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, 'Order not found.');
  const badId = await deliver('abc');
  assert.equal(badId.status, 400);
  assert.equal(badId.body.error, 'Order id must be a positive whole number.');
});
