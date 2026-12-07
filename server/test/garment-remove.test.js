// US-7.3: remove a garment that hasn't been started. Each test adds its own
// customers and workers (phones 0300568xxxx) and orders, so the tests don't
// depend on each other or on other test files.

import './env.js';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { startApp } from './helpers.js';

let app;
let garmentTypeId;
let collarId;
let workerId;

before(async () => {
  app = await startApp(createApp);
  const type = await pool.query("INSERT INTO garment_type (type_name) VALUES ('Remove Kurta') RETURNING garment_type_id");
  garmentTypeId = type.rows[0].garment_type_id;
  const option = await pool.query(
    "INSERT INTO customization_option (garment_type_id, category, option_name) VALUES ($1, 'Collar', 'Band') RETURNING option_id",
    [garmentTypeId],
  );
  collarId = option.rows[0].option_id;
  const worker = await pool.query(
    "INSERT INTO worker (name, phone, role) VALUES ('Remove Stitcher', '03005689999', 'stitcher') RETURNING worker_id",
  );
  workerId = worker.rows[0].worker_id;
});
after(async () => {
  await app.close();
  await pool.end();
});

let phoneSuffix = 0;
const nextPhone = () => `0300568${String(++phoneSuffix).padStart(4, '0')}`;

async function newCustomer(name) {
  const { rows } = await pool.query(
    "INSERT INTO customer (name, phone, address) VALUES ($1, $2, 'Test address') RETURNING customer_id",
    [name, nextPhone()],
  );
  return rows[0].customer_id;
}

// Books an order whose garments use the fabrics at the given places
// (fabricOf), and returns its id, garment ids and fabric ids.
async function addOrder(customerId, fabricOf = [0, 0]) {
  const fabrics = [
    { fabric_type: 'Lawn', color: 'White' },
    { fabric_type: 'Cotton', color: 'Navy blue' },
  ].slice(0, Math.max(...fabricOf) + 1);
  const garments = fabricOf.map((index) => ({ garment_type_id: garmentTypeId, fabric_index: index, option_ids: [collarId] }));
  const { rows } = await pool.query(
    `CALL sp_create_order($1::int, 'new', NULL, CURRENT_DATE, CURRENT_DATE + 5, 3000, 'paid'::varchar,
                          $2::jsonb, $3::jsonb, NULL)`,
    [customerId, JSON.stringify(fabrics), JSON.stringify(garments)],
  );
  const orderId = rows[0].p_order_id;
  const saved = await pool.query(
    `SELECT g.garment_id, g.fabric_id FROM garment g JOIN fabric f ON f.fabric_id = g.fabric_id
     WHERE  f.order_id = $1 ORDER BY g.garment_id`,
    [orderId],
  );
  const fabricIds = await pool.query('SELECT fabric_id FROM fabric WHERE order_id = $1 ORDER BY fabric_id', [orderId]);
  return {
    orderId,
    garmentIds: saved.rows.map((row) => row.garment_id),
    fabricIds: fabricIds.rows.map((row) => row.fabric_id),
  };
}

async function work(garmentId, status) {
  await pool.query('UPDATE garment SET worker_id = $1, status = $2 WHERE garment_id = $3', [workerId, status, garmentId]);
}

async function call(method, path) {
  const res = await fetch(app.url(path), { method });
  return { status: res.status, body: await res.json() };
}

const remove = (garmentId) => call('DELETE', `/api/garments/${garmentId}`);

async function exists(table, column, value) {
  const { rows } = await pool.query(`SELECT 1 FROM ${table} WHERE ${column} = $1`, [value]);
  return rows.length > 0;
}

test('a garment not yet started is removed with its options; its fabric goes too once nothing uses it', async () => {
  const customerId = await newCustomer('Remove Order');
  // Garments 1 and 2 are Lawn, garment 3 is Cotton.
  const { orderId, garmentIds, fabricIds } = await addOrder(customerId, [0, 0, 1]);
  const [first, second, third] = garmentIds;
  const [lawn, cotton] = fabricIds;

  const one = await remove(first);
  assert.equal(one.status, 200, one.body.error);
  assert.deepEqual(one.body, {
    garment_id: first,
    order_id: orderId,
    order_status: 'booked',
    number_of_garments: 2,
    fabric_removed: false,
  });
  assert.equal(await exists('garment', 'garment_id', first), false);
  assert.equal(await exists('garment_customization', 'garment_id', first), false);
  // Garment 2 still uses the Lawn.
  assert.equal(await exists('fabric', 'fabric_id', lawn), true);

  // The Cotton was only for garment 3, so it goes with it.
  const two = await remove(third);
  assert.equal(two.status, 200, two.body.error);
  assert.deepEqual(two.body, {
    garment_id: third,
    order_id: orderId,
    order_status: 'booked',
    number_of_garments: 1,
    fabric_removed: true,
  });
  assert.equal(await exists('fabric', 'fabric_id', cotton), false);

  // The order page: one garment, one fabric, the count updated, the price kept.
  const order = await call('GET', `/api/orders/${orderId}`);
  assert.equal(order.body.number_of_garments, 1);
  assert.equal(order.body.total_price, 3000);
  assert.deepEqual(
    order.body.garments.map((garment) => garment.garment_id),
    [second],
  );
  assert.deepEqual(
    order.body.fabrics.map((fabric) => fabric.fabric_id),
    [lawn],
  );
  // What's left is the last garment.
  assert.deepEqual(order.body.garments[0].remove, {
    allowed: false,
    reason: `An order needs at least one garment. Cancel order ${orderId} instead.`,
  });
});

test("the order's last garment can't be removed; the message says to cancel the order instead", async () => {
  const customerId = await newCustomer('Remove Last');
  const { orderId, garmentIds } = await addOrder(customerId, [0]);
  const reply = await remove(garmentIds[0]);
  assert.equal(reply.status, 409);
  assert.equal(reply.body.error, `An order needs at least one garment. Cancel order ${orderId} instead.`);
  assert.equal(await exists('garment', 'garment_id', garmentIds[0]), true);
  const order = await call('GET', `/api/orders/${orderId}`);
  assert.equal(order.body.number_of_garments, 1);
  assert.equal(order.body.fabrics.length, 1);
});

test("a garment whose work has started can't be removed; removing the only one not started can make the order ready", async () => {
  const customerId = await newCustomer('Remove Started');
  const { orderId, garmentIds } = await addOrder(customerId, [0, 0, 0]);
  const [first, second, third] = garmentIds;
  await work(first, 'completed');
  await work(second, 'cutting');

  const refused = await remove(second);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, `Garment ${second} can't be removed because work on it has already started.`);
  assert.equal(await exists('garment', 'garment_id', second), true);

  // Garment 2 finished; garment 3 was a mistake. Without it, every garment
  // is completed, so the order is ready.
  await work(second, 'completed');
  const reply = await remove(third);
  assert.equal(reply.status, 200, reply.body.error);
  assert.equal(reply.body.order_status, 'ready');
  assert.equal(reply.body.number_of_garments, 2);
  const order = await call('GET', `/api/orders/${orderId}`);
  assert.equal(order.body.status, 'ready');
  assert.deepEqual(order.body.actions.deliver, { allowed: true });
});

test("the garments of a delivered or cancelled order can't be removed", async () => {
  const customerId = await newCustomer('Remove Closed');
  const delivered = await addOrder(customerId, [0, 0]);
  for (const garmentId of delivered.garmentIds) await work(garmentId, 'completed');
  await pool.query("UPDATE orders SET status = 'delivered' WHERE order_id = $1", [delivered.orderId]);
  const cancelled = await addOrder(customerId, [0, 0]);
  await pool.query("UPDATE orders SET status = 'cancelled' WHERE order_id = $1", [cancelled.orderId]);

  for (const [{ orderId, garmentIds }, status] of [
    [delivered, 'delivered'],
    [cancelled, 'cancelled'],
  ]) {
    const reason = `Order ${orderId} is ${status}, so its garments can no longer be removed.`;
    const reply = await remove(garmentIds[1]);
    assert.equal(reply.status, 409, status);
    assert.equal(reply.body.error, reason);
    assert.equal(await exists('garment', 'garment_id', garmentIds[1]), true);
    // The order page says so before anyone tries.
    const order = await call('GET', `/api/orders/${orderId}`);
    assert.equal(order.body.number_of_garments, 2);
    assert.deepEqual(order.body.actions.remove_garments, { allowed: false, reason });
    for (const garment of order.body.garments) assert.deepEqual(garment.remove, { allowed: false, reason });
  }
});

test("each garment's answer on the order page is the one the database gives", async () => {
  const customerId = await newCustomer('Remove Match');
  const booked = await addOrder(customerId, [0, 1]);
  const mixed = await addOrder(customerId, [0, 0, 0]);
  await work(mixed.garmentIds[0], 'stitching');
  await work(mixed.garmentIds[1], 'completed');
  const single = await addOrder(customerId, [0]);
  const delivered = await addOrder(customerId, [0, 0]);
  for (const garmentId of delivered.garmentIds) await work(garmentId, 'completed');
  await pool.query("UPDATE orders SET status = 'delivered' WHERE order_id = $1", [delivered.orderId]);

  let checked = 0;
  for (const { orderId } of [booked, mixed, single, delivered]) {
    const order = await call('GET', `/api/orders/${orderId}`);
    for (const garment of order.body.garments) {
      const client = await pool.connect();
      let accepted;
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM garment WHERE garment_id = $1', [garment.garment_id]);
        accepted = true;
      } catch {
        accepted = false;
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
      assert.equal(garment.remove.allowed, accepted, `garment ${garment.garment_id} of order ${orderId}`);
      checked += 1;
    }
  }
  assert.equal(checked, 8);
});

test('unknown garments are 404, bad ids 400', async () => {
  const missing = await remove(999999999);
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error, 'Garment not found.');
  for (const bad of ['abc', '0', '-1', '1.5']) {
    const reply = await remove(bad);
    assert.equal(reply.status, 400, bad);
    assert.equal(reply.body.error, 'Garment id must be a positive whole number.');
  }
});
