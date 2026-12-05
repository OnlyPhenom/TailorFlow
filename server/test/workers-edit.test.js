// US-5.3: a worker's details with their current garments, and editing a
// worker, including marking them unavailable. Each test adds its own
// workers (phones 0300555xxxx) and customers (030055590xx), so the tests
// don't depend on each other or on other test files.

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

async function call(method, path, body) {
  const res = await fetch(app.url(`/api/workers${path}`), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const get = (workerId) => call('GET', `/${workerId}`);

let phoneSuffix = 0;
const nextPhone = () => `0300555${String(++phoneSuffix).padStart(4, '0')}`;

async function newWorker(name, role = 'stitcher') {
  const { body } = await call('POST', '', { name, phone: nextPhone(), role });
  return (await get(body.worker_id)).body;
}

// The edit as the form sends it: the changed details, and the worker as
// they were when the form was opened.
function edit(loaded, change = {}) {
  const { worker_id: workerId, name, phone, role, available } = loaded;
  return call('PUT', `/${workerId}`, {
    name,
    phone,
    role,
    available,
    ...change,
    original: { name, phone, role, available },
  });
}

// An order for a new customer, delivered in `days` days, with one garment
// per worker id given. Returns the order and garment ids.
let customerSuffix = 0;
async function orderFor(workerIds, days = 7) {
  customerSuffix += 1;
  const customer = await pool.query(
    "INSERT INTO customer (name, phone, address) VALUES ($1, $2, 'Test address') RETURNING customer_id",
    [`Edit Customer ${customerSuffix}`, `030055590${String(customerSuffix).padStart(2, '0')}`],
  );
  const type = await pool.query("SELECT garment_type_id FROM garment_type WHERE type_name = 'Kurta'");
  const delivery = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const order = await pool.query('CALL sp_create_order($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL)', [
    customer.rows[0].customer_id,
    'new',
    null,
    null,
    delivery,
    1000,
    'unpaid',
    JSON.stringify([{ fabric_type: 'Lawn', color: 'White' }]),
    JSON.stringify(
      workerIds.map((workerId) => ({ garment_type_id: type.rows[0].garment_type_id, fabric_index: 0, worker_id: workerId })),
    ),
  ]);
  const orderId = order.rows[0].p_order_id;
  const garments = await pool.query(
    'SELECT g.garment_id FROM garment g JOIN fabric f ON f.fabric_id = g.fabric_id WHERE f.order_id = $1 ORDER BY g.garment_id',
    [orderId],
  );
  return { orderId, garmentIds: garments.rows.map((r) => r.garment_id), delivery };
}

test("a worker's page lists the garments they are working on now, due first, each with its order", async () => {
  const worker = await newWorker('Edit Kashif');
  assert.deepEqual(worker.garments, []);

  const later = await orderFor([worker.worker_id, worker.worker_id], 10);
  const sooner = await orderFor([worker.worker_id], 3);
  const cancelled = await orderFor([worker.worker_id], 1);
  await pool.query("UPDATE orders SET status = 'cancelled' WHERE order_id = $1", [cancelled.orderId]);
  await pool.query("UPDATE garment SET status = 'cutting' WHERE garment_id = $1", [later.garmentIds[0]]);
  await pool.query("UPDATE garment SET status = 'completed' WHERE garment_id = $1", [later.garmentIds[1]]);

  const { status, body } = await get(worker.worker_id);
  assert.equal(status, 200);
  assert.deepEqual(
    body.garments.map((g) => [g.garment_id, g.order_id, g.type_name, g.fabric_type, g.color, g.status, g.delivery_date]),
    [
      [sooner.garmentIds[0], sooner.orderId, 'Kurta', 'Lawn', 'White', 'not_started', sooner.delivery],
      [later.garmentIds[0], later.orderId, 'Kurta', 'Lawn', 'White', 'cutting', later.delivery],
    ],
  );
  assert.match(body.garments[0].customer_name, /^Edit Customer \d+$/);
  assert.equal(typeof body.garments[0].options, 'string');
});

test('name, phone, role and availability can be edited; the phone is stored as 11 digits', async () => {
  const worker = await newWorker('Edit Tahir');
  const newPhone = nextPhone();
  const saved = await edit(worker, {
    name: '  Tahir Mehmood ',
    phone: `${newPhone.slice(0, 4)}-${newPhone.slice(4)}`,
    role: 'Cutter',
    available: false,
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body, { worker_id: worker.worker_id });

  const { body } = await get(worker.worker_id);
  assert.deepEqual(
    { name: body.name, phone: body.phone, role: body.role, available: body.available },
    { name: 'Tahir Mehmood', phone: newPhone, role: 'cutter', available: false },
  );

  // Back to available, keeping the same phone.
  const again = await edit(body, { available: true });
  assert.equal(again.status, 200);
  assert.equal((await get(worker.worker_id)).body.available, true);
});

test('the same checks as when adding a worker', async () => {
  const worker = await newWorker('Edit Checks');
  const cases = [
    [{ name: ' ', phone: '', role: '' }, 'Name, phone and role are required.'],
    [{ phone: '0300-12345' }, 'Phone must be 11 digits starting with 03, like 0321-4567890.'],
    [{ phone: '0321x4567890' }, 'Phone must be 11 digits starting with 03, like 0321-4567890.'],
    [{ role: 'tailor' }, 'Role must be cutter, stitcher, embroiderer or finisher.'],
    [{ name: 'x'.repeat(101) }, 'Name must be at most 100 characters.'],
    [{ available: 'no' }, 'Available must be true or false.'],
    // An edit must say whether the worker is available.
    [{ available: undefined }, 'Available must be true or false.'],
  ];
  for (const [change, message] of cases) {
    const refused = await edit(worker, change);
    assert.equal(refused.status, 400, message);
    assert.equal(refused.body.error, message);
  }
  assert.deepEqual((await get(worker.worker_id)).body, worker);
});

test('a phone another worker has is refused, naming that worker', async () => {
  const worker = await newWorker('Edit Phone One');
  const other = await newWorker('Edit Phone Two');
  const refused = await edit(worker, { phone: other.phone });
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.body, {
    error: 'A worker with this phone number already exists.',
    worker_id: other.worker_id,
    worker_name: 'Edit Phone Two',
  });
});

test('two workers given the same new phone at the same moment: only one gets it', async () => {
  const first = await newWorker('Edit Race One');
  const second = await newWorker('Edit Race Two');
  const shared = nextPhone();
  const replies = await Promise.all([edit(first, { phone: shared }), edit(second, { phone: shared })]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
  const refused = replies.find((r) => r.status === 409);
  assert.equal(refused.body.error, 'A worker with this phone number already exists.');
  const { rows } = await pool.query('SELECT count(*) AS n FROM worker WHERE phone = $1', [shared]);
  assert.equal(rows[0].n, 1);
});

test('a change made by someone else since the form was opened is not overwritten', async () => {
  const worker = await newWorker('Edit Stale');
  assert.equal((await edit(worker, { role: 'finisher' })).status, 200);

  const stale = await edit(worker, { name: 'Edit Stale Renamed' });
  assert.equal(stale.status, 409);
  assert.deepEqual(stale.body, {
    error: 'Someone else changed this worker while you were editing. Load the latest details and make your change again.',
    changed: true,
  });
  const now = (await get(worker.worker_id)).body;
  assert.equal(now.name, 'Edit Stale');
  assert.equal(now.role, 'finisher');

  // Two edits from the same form at the same moment: one is saved.
  const replies = await Promise.all([edit(now, { name: 'Edit Stale A' }), edit(now, { name: 'Edit Stale B' })]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
});

test('an edit without the details as they were is refused', async () => {
  const worker = await newWorker('Edit Original');
  const { worker_id: workerId, name, phone, role } = worker;
  for (const original of [undefined, 'x', [], { name, phone, role }, { name, phone, role, available: 'true' }]) {
    const refused = await call('PUT', `/${workerId}`, { name, phone, role, available: true, original });
    assert.equal(refused.status, 400);
    assert.equal(refused.body.error, 'The edit must include the details as they were when the form was opened.');
  }
});

test('marked unavailable: their garments stay with them, but no new garment can be given to them', async () => {
  const worker = await newWorker('Edit Away');
  const order = await orderFor([worker.worker_id]);

  assert.equal((await edit(worker, { available: false })).status, 200);

  // Existing garments stay assigned, and work on them can go on.
  const { body } = await get(worker.worker_id);
  assert.deepEqual(
    body.garments.map((g) => g.garment_id),
    order.garmentIds,
  );
  await pool.query("UPDATE garment SET status = 'cutting' WHERE garment_id = $1", [order.garmentIds[0]]);
  const { rows } = await pool.query('SELECT worker_id, status FROM garment WHERE garment_id = $1', [order.garmentIds[0]]);
  assert.deepEqual(rows[0], { worker_id: worker.worker_id, status: 'cutting' });

  // Not offered: the list of available workers leaves them out...
  const offered = await call('GET', '?available=true');
  assert.ok(!offered.body.some((w) => w.worker_id === worker.worker_id));
  // ...and the database refuses new work for them.
  await assert.rejects(orderFor([worker.worker_id]), /This worker is marked as unavailable and can't be given new work\./);

  // Available again: they can be given work again.
  assert.equal((await edit(body, { available: true })).status, 200);
  await orderFor([worker.worker_id]);
  assert.equal((await get(worker.worker_id)).body.garments.length, 2);
});

test('an unknown worker answers 404, and a bad id 400', async () => {
  const worker = await newWorker('Edit Missing');
  const missing = await call('PUT', '/999999', {
    name: 'A',
    phone: worker.phone,
    role: 'cutter',
    available: true,
    original: { name: 'A', phone: worker.phone, role: 'cutter', available: true },
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error, 'Worker not found.');
  assert.equal((await call('PUT', '/abc', {})).status, 400);
});
