// US-6.4: the order page. Each test adds its own customers (phones
// 0300560xxxx) and orders, so it doesn't depend on other test files.

import './env.js';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { startApp } from './helpers.js';

let app;
let kurta;
let trouser;
const options = {};
let workerId;

before(async () => {
  app = await startApp(createApp);
  const type = async (name) =>
    (await pool.query('INSERT INTO garment_type (type_name) VALUES ($1) RETURNING garment_type_id', [name])).rows[0]
      .garment_type_id;
  kurta = await type('Detail Kurta');
  trouser = await type('Detail Trouser');
  for (const [category, name] of [
    ['Cuff', 'Round'],
    ['Collar', 'Band'],
  ]) {
    const { rows } = await pool.query(
      'INSERT INTO customization_option (garment_type_id, category, option_name) VALUES ($1, $2, $3) RETURNING option_id',
      [kurta, category, name],
    );
    options[name] = rows[0].option_id;
  }
  const worker = await pool.query(
    "INSERT INTO worker (name, phone, role) VALUES ('Detail Cutter', '03005609001', 'cutter') RETURNING worker_id",
  );
  workerId = worker.rows[0].worker_id;
});
after(async () => {
  await app.close();
  await pool.end();
});

let phoneSuffix = 0;
async function newCustomer(name, { mainAccountId = null, address = 'House 1, Test Street' } = {}) {
  if (mainAccountId) {
    const { rows } = await pool.query(
      'INSERT INTO customer (name, main_account_id) VALUES ($1, $2) RETURNING customer_id',
      [name, mainAccountId],
    );
    return rows[0].customer_id;
  }
  phoneSuffix += 1;
  const phone = `0300560${String(phoneSuffix).padStart(4, '0')}`;
  const { rows } = await pool.query(
    'INSERT INTO customer (name, phone, address) VALUES ($1, $2, $3) RETURNING customer_id',
    [name, phone, address],
  );
  return { id: rows[0].customer_id, phone, address };
}

// Books an order through sp_create_order. One Lawn fabric and one Kurta
// unless `fabrics` and `garments` say otherwise.
async function addOrder(
  customerId,
  {
    due = 5,
    payment = 'unpaid',
    price = 3000,
    original = null,
    fabrics = [{ fabric_type: 'Lawn', color: 'White' }],
    garments = [{ garment_type_id: kurta, fabric_index: 0 }],
  } = {},
) {
  const { rows } = await pool.query(
    `CALL sp_create_order($1::int, $2::varchar, $3::int, CURRENT_DATE - 10, CURRENT_DATE + $4::int, $5::numeric,
                          $6::varchar, $7::jsonb, $8::jsonb, NULL)`,
    [
      customerId,
      original ? 'alteration' : 'new',
      original,
      due,
      price,
      payment,
      JSON.stringify(fabrics),
      JSON.stringify(garments),
    ],
  );
  return rows[0].p_order_id;
}

const garmentIds = async (orderId) =>
  (
    await pool.query(
      `SELECT g.garment_id FROM garment g JOIN fabric f ON f.fabric_id = g.fabric_id
       WHERE f.order_id = $1 ORDER BY g.garment_id`,
      [orderId],
    )
  ).rows.map((row) => row.garment_id);

// Moves every garment of the order to `status`, with the worker.
async function work(orderId, status) {
  await pool.query(
    `UPDATE garment SET worker_id = $1, status = $2
     WHERE  fabric_id IN (SELECT fabric_id FROM fabric WHERE order_id = $3)`,
    [workerId, status, orderId],
  );
}

async function deliver(orderId) {
  await work(orderId, 'completed');
  await pool.query("UPDATE orders SET payment_status = 'paid', status = 'delivered' WHERE order_id = $1", [orderId]);
}

async function get(path) {
  const res = await fetch(app.url(path));
  return { status: res.status, body: await res.json() };
}

test("shows the customer, dates, price, payment, status and fabrics; a family member's order has the family's phone and address", async () => {
  const main = await newCustomer('Detail Main', { address: 'House 7, Garden Town' });
  const member = await newCustomer('Detail Member', { mainAccountId: main.id });
  const orderId = await addOrder(member, {
    due: -2,
    payment: 'advance',
    price: 7250.5,
    fabrics: [
      { fabric_type: 'Lawn', color: 'White' },
      { fabric_type: 'Cotton', color: 'Navy blue' },
    ],
    garments: [
      { garment_type_id: kurta, fabric_index: 1 },
      { garment_type_id: trouser, fabric_index: 0 },
    ],
  });

  const { status, body } = await get(`/api/orders/${orderId}`);
  assert.equal(status, 200);
  const { rows } = await pool.query(
    `SELECT to_char(CURRENT_DATE - 10, 'YYYY-MM-DD') AS booked, to_char(CURRENT_DATE - 2, 'YYYY-MM-DD') AS due`,
  );
  const { fabrics, garments, alterations, actions, ...order } = body;
  assert.deepEqual(order, {
    order_id: orderId,
    order_type: 'new',
    original_order_id: null,
    customer_id: member,
    customer_name: 'Detail Member',
    main_account_id: main.id,
    main_account_name: 'Detail Main',
    phone: main.phone,
    address: 'House 7, Garden Town',
    order_date: rows[0].booked,
    delivery_date: rows[0].due,
    days_left: -2,
    overdue: true,
    number_of_garments: 2,
    total_price: 7250.5,
    status: 'booked',
    payment_status: 'advance',
  });
  // In the order they were added.
  assert.deepEqual(
    fabrics.map(({ fabric_type, color }) => [fabric_type, color]),
    [
      ['Lawn', 'White'],
      ['Cotton', 'Navy blue'],
    ],
  );
  assert.equal(garments.length, 2);
  assert.deepEqual(alterations, []);
  assert.ok(actions);

  // A main account's own order has its own phone and address.
  const own = await addOrder(main.id);
  const { body: mainOrder } = await get(`/api/orders/${own}`);
  assert.deepEqual(
    [mainOrder.customer_name, mainOrder.main_account_id, mainOrder.phone, mainOrder.address, mainOrder.overdue],
    ['Detail Main', null, main.phone, 'House 7, Garden Town', false],
  );
});

test('each garment shows its type, fabric, options, worker, status and notes', async () => {
  const { id: customerId } = await newCustomer('Detail Garments');
  const orderId = await addOrder(customerId, {
    fabrics: [
      { fabric_type: 'Lawn', color: 'White' },
      { fabric_type: 'Cotton', color: 'Navy blue' },
    ],
    garments: [
      { garment_type_id: kurta, fabric_index: 1, option_ids: [options.Round, options.Band], notes: 'Loose fit' },
      { garment_type_id: trouser, fabric_index: 0 },
    ],
  });
  const [first, second] = await garmentIds(orderId);
  await pool.query("UPDATE garment SET worker_id = $1, status = 'cutting' WHERE garment_id = $2", [workerId, first]);

  const { body } = await get(`/api/orders/${orderId}`);
  const [lawn, cotton] = body.fabrics;
  assert.deepEqual(body.garments, [
    {
      garment_id: first,
      garment_type_id: kurta,
      type_name: 'Detail Kurta',
      fabric_id: cotton.fabric_id,
      fabric_type: 'Cotton',
      color: 'Navy blue',
      worker_id: workerId,
      worker_name: 'Detail Cutter',
      worker_role: 'cutter',
      status: 'cutting',
      notes: 'Loose fit',
      // From vw_garment_details, by category.
      options: 'Collar: Band, Cuff: Round',
      remove: { allowed: false, reason: `Garment ${first} can't be removed because work on it has already started.` },
    },
    {
      garment_id: second,
      garment_type_id: trouser,
      type_name: 'Detail Trouser',
      fabric_id: lawn.fabric_id,
      fabric_type: 'Lawn',
      color: 'White',
      worker_id: null,
      worker_name: null,
      worker_role: null,
      status: 'not_started',
      notes: null,
      options: '',
      remove: { allowed: true },
    },
  ]);
  // The order follows its garments.
  assert.equal(body.status, 'cutting');
});

test('links to the original order, and the original lists its alterations', async () => {
  const { id: customerId } = await newCustomer('Detail Alterations');
  const original = await addOrder(customerId, { due: -5 });
  await deliver(original);
  const first = await addOrder(customerId, { original, due: 3 });
  const second = await addOrder(customerId, { original, due: 1 });

  const { body: originalOrder } = await get(`/api/orders/${original}`);
  assert.equal(originalOrder.original_order_id, null);
  assert.deepEqual(
    originalOrder.alterations.map(({ order_id, status }) => [order_id, status]),
    [
      [first, 'booked'],
      [second, 'booked'],
    ],
  );
  const { rows } = await pool.query(
    `SELECT to_char(order_date, 'YYYY-MM-DD') AS order_date, to_char(delivery_date, 'YYYY-MM-DD') AS delivery_date
     FROM orders WHERE order_id = $1`,
    [first],
  );
  assert.deepEqual(originalOrder.alterations[0], { order_id: first, ...rows[0], status: 'booked' });

  const { body: alteration } = await get(`/api/orders/${second}`);
  assert.deepEqual(
    [alteration.order_type, alteration.original_order_id, alteration.alterations],
    ['alteration', original, []],
  );
});

// Tries a change inside a transaction that is always rolled back, to see
// whether the database itself accepts it.
async function databaseAccepts(sql, params) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql, params);
    return true;
  } catch {
    return false;
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

test('only allowed actions are offered, each refusal says why, and they match what the database accepts', async () => {
  const { id: customerId } = await newCustomer('Detail Actions');
  const two = [
    { garment_type_id: kurta, fabric_index: 0 },
    { garment_type_id: trouser, fabric_index: 0 },
  ];
  const booked = await addOrder(customerId, { garments: two });
  // One garment completed and one in cutting: the order is stitching.
  const stitching = await addOrder(customerId, { payment: 'advance', garments: two });
  await pool.query(
    "UPDATE garment SET worker_id = $1, status = 'completed' WHERE garment_id = $2",
    [workerId, (await garmentIds(stitching))[0]],
  );
  await pool.query(
    "UPDATE garment SET worker_id = $1, status = 'cutting' WHERE garment_id = $2",
    [workerId, (await garmentIds(stitching))[1]],
  );
  const readyUnpaid = await addOrder(customerId, { payment: 'advance' });
  await work(readyUnpaid, 'completed');
  const readyPaid = await addOrder(customerId, { payment: 'paid' });
  await work(readyPaid, 'completed');
  const delivered = await addOrder(customerId, { due: -1 });
  await deliver(delivered);
  const cancelled = await addOrder(customerId);
  await pool.query("UPDATE orders SET status = 'cancelled' WHERE order_id = $1", [cancelled]);

  const actionsOf = async (orderId) => (await get(`/api/orders/${orderId}`)).body.actions;
  const yes = { allowed: true };
  const no = (reason) => ({ allowed: false, reason });

  assert.deepEqual(await actionsOf(booked), {
    change_payment: yes,
    edit: yes,
    cancel: yes,
    deliver: no(
      `Order ${booked} can't be delivered yet: 2 of 2 garments are not completed yet, and the payment isn't marked as paid.`,
    ),
    assign_workers: yes,
    change_garment_status: yes,
    remove_garments: yes,
    new_alteration: no(`Only delivered orders can be altered. Order ${booked} is still booked.`),
  });
  assert.deepEqual(await actionsOf(stitching), {
    change_payment: yes,
    edit: yes,
    cancel: no(`Order ${stitching} can't be cancelled because cutting has already started.`),
    deliver: no(
      `Order ${stitching} can't be delivered yet: 1 of 2 garments is not completed yet, and the payment isn't marked as paid.`,
    ),
    assign_workers: yes,
    change_garment_status: yes,
    remove_garments: yes,
    new_alteration: no(`Only delivered orders can be altered. Order ${stitching} is still stitching.`),
  });
  assert.deepEqual((await actionsOf(readyUnpaid)).deliver, no(`Order ${readyUnpaid} can't be delivered yet: the payment isn't marked as paid.`));
  assert.deepEqual(await actionsOf(readyPaid), {
    change_payment: yes,
    edit: yes,
    cancel: no(`Order ${readyPaid} can't be cancelled because cutting has already started.`),
    deliver: yes,
    assign_workers: yes,
    change_garment_status: yes,
    remove_garments: yes,
    new_alteration: no(`Only delivered orders can be altered. Order ${readyPaid} is still ready.`),
  });
  const locked = (orderId, state) => no(`Order ${orderId} is ${state}, so it can no longer be changed.`);
  assert.deepEqual(await actionsOf(delivered), {
    change_payment: locked(delivered, 'delivered'),
    edit: locked(delivered, 'delivered'),
    cancel: locked(delivered, 'delivered'),
    deliver: locked(delivered, 'delivered'),
    assign_workers: no(`Order ${delivered} is delivered, so its garments can no longer be changed.`),
    change_garment_status: no(`Order ${delivered} is delivered, so its garments can no longer be changed.`),
    remove_garments: no(`Order ${delivered} is delivered, so its garments can no longer be removed.`),
    new_alteration: yes,
  });
  assert.deepEqual(await actionsOf(cancelled), {
    change_payment: locked(cancelled, 'cancelled'),
    edit: locked(cancelled, 'cancelled'),
    cancel: locked(cancelled, 'cancelled'),
    deliver: locked(cancelled, 'cancelled'),
    assign_workers: no(`Order ${cancelled} is cancelled, so its garments can no longer be changed.`),
    change_garment_status: no(`Order ${cancelled} is cancelled, so its garments can no longer be changed.`),
    remove_garments: no(`Order ${cancelled} is cancelled, so its garments can no longer be removed.`),
    new_alteration: no(`Only delivered orders can be altered. Order ${cancelled} was cancelled.`),
  });

  // Each answer is the one the database gives when the change is tried.
  for (const orderId of [booked, stitching, readyUnpaid, readyPaid, delivered, cancelled]) {
    const actions = await actionsOf(orderId);
    const tries = {
      cancel: ["UPDATE orders SET status = 'cancelled' WHERE order_id = $1", [orderId]],
      deliver: ["UPDATE orders SET status = 'delivered' WHERE order_id = $1", [orderId]],
      change_payment: [
        "UPDATE orders SET payment_status = CASE payment_status WHEN 'paid' THEN 'unpaid' ELSE 'paid' END WHERE order_id = $1",
        [orderId],
      ],
      edit: ['UPDATE orders SET total_price = total_price + 1 WHERE order_id = $1', [orderId]],
      assign_workers: [
        'UPDATE garment SET worker_id = worker_id WHERE fabric_id IN (SELECT fabric_id FROM fabric WHERE order_id = $1)',
        [orderId],
      ],
      change_garment_status: [
        'UPDATE garment SET status = status WHERE fabric_id IN (SELECT fabric_id FROM fabric WHERE order_id = $1)',
        [orderId],
      ],
      new_alteration: [
        `CALL sp_create_order($1::int, 'alteration', $2::int, NULL, CURRENT_DATE + 5, 500::numeric, 'unpaid'::varchar,
                              '[{"fabric_type": "Customer''s garment", "color": "White"}]'::jsonb,
                              $3::jsonb, NULL)`,
        [customerId, orderId, JSON.stringify([{ garment_type_id: kurta, fabric_index: 0 }])],
      ],
    };
    for (const [action, [sql, params]] of Object.entries(tries)) {
      assert.equal(await databaseAccepts(sql, params), actions[action].allowed, `order ${orderId}: ${action}`);
    }
  }
});

test('an unknown order answers 404, and a bad id 400', async () => {
  assert.deepEqual(await get('/api/orders/99999999'), { status: 404, body: { error: 'Order not found.' } });
  for (const bad of ['abc', '0', '-1', '1.5', '1e3']) {
    assert.deepEqual(await get(`/api/orders/${bad}`), {
      status: 400,
      body: { error: 'Order id must be a positive whole number.' },
    });
  }
});
