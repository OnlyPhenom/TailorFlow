// US-7.1: assign a garment to a worker. Each test adds its own customers
// and workers (phones 0300566xxxx) and orders, so the tests don't depend
// on each other or on other test files.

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
  const type = await pool.query("INSERT INTO garment_type (type_name) VALUES ('Assign Kurta') RETURNING garment_type_id");
  garmentTypeId = type.rows[0].garment_type_id;
});
after(async () => {
  await app.close();
  await pool.end();
});

let phoneSuffix = 0;
const nextPhone = () => `0300566${String(++phoneSuffix).padStart(4, '0')}`;

async function newCustomer(name) {
  const { rows } = await pool.query(
    "INSERT INTO customer (name, phone, address) VALUES ($1, $2, 'Test address') RETURNING customer_id",
    [name, nextPhone()],
  );
  return rows[0].customer_id;
}

async function newWorker(name, role = 'stitcher', available = true) {
  const { rows } = await pool.query(
    'INSERT INTO worker (name, phone, role, available) VALUES ($1, $2, $3, $4) RETURNING worker_id',
    [name, nextPhone(), role, available],
  );
  return rows[0].worker_id;
}

// Books an order with `count` garments and returns its id and garment ids.
async function addOrder(customerId, count = 2) {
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
  return { orderId, garmentIds: garments.rows.map((row) => row.garment_id) };
}

async function call(method, path, body) {
  const res = await fetch(app.url(path), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const assign = (garmentId, workerId) => call('PATCH', `/api/garments/${garmentId}`, { worker_id: workerId });

async function workerOf(garmentId) {
  const { rows } = await pool.query('SELECT worker_id, status FROM garment WHERE garment_id = $1', [garmentId]);
  return rows[0];
}

test('a garment is given to a worker, and reassigning replaces the old one', async () => {
  const customerId = await newCustomer('Assign Order');
  const { orderId, garmentIds } = await addOrder(customerId);
  const rashid = await newWorker('Assign Rashid', 'cutter');
  const imran = await newWorker('Assign Imran', 'stitcher');

  const first = await assign(garmentIds[0], rashid);
  assert.equal(first.status, 200, first.body.error);
  assert.deepEqual(first.body, {
    garment_id: garmentIds[0],
    status: 'not_started',
    worker_id: rashid,
    worker_name: 'Assign Rashid',
    worker_role: 'cutter',
  });

  // Work starts, then the garment goes to someone else.
  await pool.query("UPDATE garment SET status = 'cutting' WHERE garment_id = $1", [garmentIds[0]]);
  const again = await assign(garmentIds[0], imran);
  assert.equal(again.status, 200, again.body.error);
  assert.deepEqual(again.body, {
    garment_id: garmentIds[0],
    status: 'cutting',
    worker_id: imran,
    worker_name: 'Assign Imran',
    worker_role: 'stitcher',
  });
  // One worker: the new one, and the work carries on where it was.
  assert.deepEqual(await workerOf(garmentIds[0]), { worker_id: imran, status: 'cutting' });
  // The other garment isn't touched.
  assert.deepEqual(await workerOf(garmentIds[1]), { worker_id: null, status: 'not_started' });

  // The order page and the workers' pages show it.
  const order = await call('GET', `/api/orders/${orderId}`);
  const shown = order.body.garments.find((garment) => garment.garment_id === garmentIds[0]);
  assert.equal(shown.worker_id, imran);
  assert.equal(shown.worker_name, 'Assign Imran');
  assert.equal(shown.worker_role, 'stitcher');
  assert.deepEqual(order.body.actions.assign_workers, { allowed: true });
  const imranPage = await call('GET', `/api/workers/${imran}`);
  assert.deepEqual(imranPage.body.garments.map((garment) => garment.garment_id), [garmentIds[0]]);
  const rashidPage = await call('GET', `/api/workers/${rashid}`);
  assert.deepEqual(rashidPage.body.garments, []);
});

test("a worker marked unavailable can't be given new work", async () => {
  const customerId = await newCustomer('Assign Away');
  const { garmentIds } = await addOrder(customerId);
  const away = await newWorker('Assign Away Worker', 'stitcher', false);
  const refused = await assign(garmentIds[0], away);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, "This worker is marked as unavailable and can't be given new work.");
  assert.deepEqual(await workerOf(garmentIds[0]), { worker_id: null, status: 'not_started' });

  // Someone who goes away keeps what they already have.
  const busy = await newWorker('Assign Busy Worker');
  assert.equal((await assign(garmentIds[1], busy)).status, 200);
  await pool.query('UPDATE worker SET available = false WHERE worker_id = $1', [busy]);
  assert.equal((await assign(garmentIds[1], busy)).status, 200);
  assert.equal((await assign(garmentIds[0], busy)).status, 409);
});

test("the garments of a delivered or cancelled order can't be reassigned", async () => {
  const customerId = await newCustomer('Assign Closed');
  const worker = await newWorker('Assign Closed Worker');
  const other = await newWorker('Assign Closed Other');

  const delivered = await addOrder(customerId, 1);
  await pool.query("UPDATE garment SET worker_id = $1, status = 'completed' WHERE garment_id = $2", [
    worker,
    delivered.garmentIds[0],
  ]);
  await pool.query("UPDATE orders SET status = 'delivered' WHERE order_id = $1", [delivered.orderId]);
  const cancelled = await addOrder(customerId, 1);
  await pool.query("UPDATE orders SET status = 'cancelled' WHERE order_id = $1", [cancelled.orderId]);

  for (const [{ orderId, garmentIds }, status, before] of [
    [delivered, 'delivered', { worker_id: worker, status: 'completed' }],
    [cancelled, 'cancelled', { worker_id: null, status: 'not_started' }],
  ]) {
    const reason = `Order ${orderId} is ${status}, so its garments can no longer be changed.`;
    const reply = await assign(garmentIds[0], other);
    assert.equal(reply.status, 409, status);
    assert.equal(reply.body.error, reason);
    assert.deepEqual(await workerOf(garmentIds[0]), before);
    // The order page says so before anyone tries.
    const order = await call('GET', `/api/orders/${orderId}`);
    assert.deepEqual(order.body.actions.assign_workers, { allowed: false, reason });
  }
});

test('the worker must be given; unknown workers and garments are 404, bad ids 400', async () => {
  const customerId = await newCustomer('Assign Wrong');
  const { garmentIds } = await addOrder(customerId, 1);
  const worker = await newWorker('Assign Wrong Worker');

  for (const body of [{}, { worker_id: null }, { worker_id: '' }, undefined, { worker: worker }]) {
    const reply = await call('PATCH', `/api/garments/${garmentIds[0]}`, body);
    assert.equal(reply.status, 400, JSON.stringify(body));
    assert.equal(reply.body.error, 'Choose a worker.');
  }
  for (const wrong of ['abc', 0, -1, 1.5, '7 ', [worker], true]) {
    const reply = await assign(garmentIds[0], wrong);
    assert.equal(reply.status, 400, JSON.stringify(wrong));
    assert.equal(reply.body.error, 'Worker must be a positive whole number.');
  }
  const noWorker = await assign(garmentIds[0], 999999999);
  assert.equal(noWorker.status, 404);
  assert.equal(noWorker.body.error, 'Worker not found.');
  assert.deepEqual(await workerOf(garmentIds[0]), { worker_id: null, status: 'not_started' });

  // A worker given as text, as a form sends it, is fine.
  assert.equal((await assign(garmentIds[0], String(worker))).status, 200);

  const noGarment = await assign(999999999, worker);
  assert.equal(noGarment.status, 404);
  assert.equal(noGarment.body.error, 'Garment not found.');
  const badId = await assign('abc', worker);
  assert.equal(badId.status, 400);
  assert.equal(badId.body.error, 'Garment id must be a positive whole number.');
});
