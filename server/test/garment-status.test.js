// US-7.2: change a garment's status, and the order's status follows. Each
// test adds its own customers and workers (phones 0300567xxxx) and orders,
// so the tests don't depend on each other or on other test files.

import './env.js';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { startApp } from './helpers.js';

let app;
let garmentTypeId;

before(async () => {
  app = await startApp(createApp);
  const type = await pool.query("INSERT INTO garment_type (type_name) VALUES ('Status Kurta') RETURNING garment_type_id");
  garmentTypeId = type.rows[0].garment_type_id;
});
after(async () => {
  await app.close();
  await pool.end();
});

let phoneSuffix = 0;
const nextPhone = () => `0300567${String(++phoneSuffix).padStart(4, '0')}`;

async function newCustomer(name) {
  const { rows } = await pool.query(
    "INSERT INTO customer (name, phone, address) VALUES ($1, $2, 'Test address') RETURNING customer_id",
    [name, nextPhone()],
  );
  return rows[0].customer_id;
}

async function newWorker(name) {
  const { rows } = await pool.query(
    "INSERT INTO worker (name, phone, role) VALUES ($1, $2, 'stitcher') RETURNING worker_id",
    [name, nextPhone()],
  );
  return rows[0].worker_id;
}

// Books an order with `count` garments, each given to `workerId` (if any),
// and returns its id and garment ids.
async function addOrder(customerId, count, workerId = null) {
  const { rows } = await pool.query(
    `CALL sp_create_order($1::int, 'new', NULL, CURRENT_DATE, CURRENT_DATE + 5, 3000, 'paid'::varchar,
                          '[{"fabric_type": "Lawn", "color": "White"}]'::jsonb, $2::jsonb, NULL)`,
    [customerId, JSON.stringify(Array.from({ length: count }, () => ({ garment_type_id: garmentTypeId, fabric_index: 0 })))],
  );
  const orderId = rows[0].p_order_id;
  const garments = await pool.query(
    `SELECT g.garment_id FROM garment g JOIN fabric f ON f.fabric_id = g.fabric_id
     WHERE  f.order_id = $1 ORDER BY g.garment_id`,
    [orderId],
  );
  const garmentIds = garments.rows.map((row) => row.garment_id);
  if (workerId) {
    await pool.query('UPDATE garment SET worker_id = $1 WHERE garment_id = ANY($2)', [workerId, garmentIds]);
  }
  return { orderId, garmentIds };
}

async function call(method, path, body) {
  const res = await fetch(app.url(path), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const setStatus = (garmentId, status) => call('PATCH', `/api/garments/${garmentId}`, { status });

async function orderStatus(orderId) {
  const { rows } = await pool.query('SELECT status FROM orders WHERE order_id = $1', [orderId]);
  return rows[0].status;
}

async function garmentStatus(garmentId) {
  const { rows } = await pool.query('SELECT status FROM garment WHERE garment_id = $1', [garmentId]);
  return rows[0].status;
}

test('the order follows its garments: booked, cutting, stitching, then ready when all are completed', async () => {
  const customerId = await newCustomer('Status Order');
  const worker = await newWorker('Status Worker');
  const { orderId, garmentIds } = await addOrder(customerId, 2, worker);
  const [first, second] = garmentIds;
  assert.equal(await orderStatus(orderId), 'booked');

  // Each step: the garment, its new status, and the order's status after.
  for (const [garmentId, status, expected] of [
    [first, 'cutting', 'cutting'],
    [second, 'cutting', 'cutting'],
    [first, 'stitching', 'stitching'],
    [first, 'completed', 'stitching'],
    [second, 'stitching', 'stitching'],
    [second, 'completed', 'ready'],
  ]) {
    const reply = await setStatus(garmentId, status);
    assert.equal(reply.status, 200, reply.body.error);
    assert.deepEqual(reply.body, { garment_id: garmentId, status, order_id: orderId, order_status: expected });
    assert.equal(await garmentStatus(garmentId), status);
    assert.equal(await orderStatus(orderId), expected, `${status} on garment ${garmentId}`);
  }

  // The order page shows it, and the ready, paid order can now be delivered.
  const order = await call('GET', `/api/orders/${orderId}`);
  assert.equal(order.body.status, 'ready');
  assert.deepEqual(
    order.body.garments.map((garment) => garment.status),
    ['completed', 'completed'],
  );
  assert.deepEqual(order.body.actions.change_garment_status, { allowed: true });
  assert.deepEqual(order.body.actions.deliver, { allowed: true });
});

test('a mistake can be put right, and the order is only ready while every garment is completed', async () => {
  const customerId = await newCustomer('Status Undo');
  const worker = await newWorker('Status Undo Worker');
  const { orderId, garmentIds } = await addOrder(customerId, 2, worker);
  for (const garmentId of garmentIds) await setStatus(garmentId, 'completed');
  assert.equal(await orderStatus(orderId), 'ready');

  // One garment wasn't finished after all: the order is no longer ready.
  const back = await setStatus(garmentIds[1], 'stitching');
  assert.equal(back.status, 200, back.body.error);
  assert.equal(back.body.order_status, 'stitching');
  const order = await call('GET', `/api/orders/${orderId}`);
  assert.equal(order.body.actions.deliver.allowed, false);
  assert.match(order.body.actions.deliver.reason, /1 of 2 garments is not completed yet/);

  // Back to not started, everything: the order is booked again.
  for (const garmentId of garmentIds) await setStatus(garmentId, 'not_started');
  assert.equal(await orderStatus(orderId), 'booked');

  // The same status again is fine and changes nothing.
  const same = await setStatus(garmentIds[0], 'not_started');
  assert.equal(same.status, 200, same.body.error);
  assert.equal(same.body.order_status, 'booked');
});

test("work can't start on a garment without a worker", async () => {
  const customerId = await newCustomer('Status No Worker');
  const { orderId, garmentIds } = await addOrder(customerId, 1);
  for (const status of ['cutting', 'stitching', 'completed']) {
    const reply = await setStatus(garmentIds[0], status);
    assert.equal(reply.status, 409, status);
    assert.equal(reply.body.error, `Assign a worker to garment ${garmentIds[0]} before starting work on it.`);
  }
  assert.equal(await garmentStatus(garmentIds[0]), 'not_started');
  assert.equal(await orderStatus(orderId), 'booked');
  // Not started is still fine without one.
  assert.equal((await setStatus(garmentIds[0], 'not_started')).status, 200);

  // Once someone has it, work can start.
  const worker = await newWorker('Status Late Worker');
  assert.equal((await call('PATCH', `/api/garments/${garmentIds[0]}`, { worker_id: worker })).status, 200);
  const started = await setStatus(garmentIds[0], 'cutting');
  assert.equal(started.status, 200, started.body.error);
  assert.equal(started.body.order_status, 'cutting');
});

test("the garments of a delivered or cancelled order can't change status", async () => {
  const customerId = await newCustomer('Status Closed');
  const worker = await newWorker('Status Closed Worker');

  const delivered = await addOrder(customerId, 1, worker);
  await setStatus(delivered.garmentIds[0], 'completed');
  await pool.query("UPDATE orders SET status = 'delivered' WHERE order_id = $1", [delivered.orderId]);
  const cancelled = await addOrder(customerId, 1, worker);
  await pool.query("UPDATE orders SET status = 'cancelled' WHERE order_id = $1", [cancelled.orderId]);

  for (const [{ orderId, garmentIds }, status, before] of [
    [delivered, 'delivered', 'completed'],
    [cancelled, 'cancelled', 'not_started'],
  ]) {
    const reason = `Order ${orderId} is ${status}, so its garments can no longer be changed.`;
    const reply = await setStatus(garmentIds[0], 'stitching');
    assert.equal(reply.status, 409, status);
    assert.equal(reply.body.error, reason);
    assert.equal(await garmentStatus(garmentIds[0]), before);
    assert.equal(await orderStatus(orderId), status);
    // The order page says so before anyone tries.
    const order = await call('GET', `/api/orders/${orderId}`);
    assert.deepEqual(order.body.actions.change_garment_status, { allowed: false, reason });
  }
});

test('the status must be one of the four; one thing at a time; unknown garments are 404', async () => {
  const customerId = await newCustomer('Status Wrong');
  const worker = await newWorker('Status Wrong Worker');
  const { garmentIds } = await addOrder(customerId, 1, worker);

  for (const wrong of ['ready', 'Cutting', 'not started', '', null, 3, ['cutting'], true]) {
    const reply = await setStatus(garmentIds[0], wrong);
    assert.equal(reply.status, 400, JSON.stringify(wrong));
    assert.equal(reply.body.error, 'Status must be one of: not started, cutting, stitching, completed.');
  }
  const both = await call('PATCH', `/api/garments/${garmentIds[0]}`, { status: 'cutting', worker_id: worker });
  assert.equal(both.status, 400);
  assert.equal(both.body.error, 'Change one thing at a time: the worker or the status.');
  assert.equal(await garmentStatus(garmentIds[0]), 'not_started');

  const noGarment = await setStatus(999999999, 'cutting');
  assert.equal(noGarment.status, 404);
  assert.equal(noGarment.body.error, 'Garment not found.');
  const badId = await setStatus('abc', 'cutting');
  assert.equal(badId.status, 400);
  assert.equal(badId.body.error, 'Garment id must be a positive whole number.');
});
