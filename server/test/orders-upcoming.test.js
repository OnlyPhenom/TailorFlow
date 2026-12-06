// US-6.5: upcoming deliveries. Each test adds its own customers (phones
// 0300561xxxx) and reads back only their orders, because other test files
// add orders to the same database at the same time.

import './env.js';

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';

import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { startApp } from './helpers.js';

let app;
let garmentTypeId;
let workerId;

before(async () => {
  app = await startApp(createApp);
  const type = await pool.query(
    "INSERT INTO garment_type (type_name) VALUES ('Upcoming Kurta') RETURNING garment_type_id",
  );
  garmentTypeId = type.rows[0].garment_type_id;
  const worker = await pool.query(
    "INSERT INTO worker (name, phone, role) VALUES ('Upcoming Cutter', '03005619001', 'cutter') RETURNING worker_id",
  );
  workerId = worker.rows[0].worker_id;
});
after(async () => {
  await app.close();
  await pool.end();
});

let phoneSuffix = 0;
async function newCustomer(name, mainAccountId = null) {
  if (mainAccountId) {
    const { rows } = await pool.query(
      'INSERT INTO customer (name, main_account_id) VALUES ($1, $2) RETURNING customer_id',
      [name, mainAccountId],
    );
    return { id: rows[0].customer_id };
  }
  phoneSuffix += 1;
  const phone = `0300561${String(phoneSuffix).padStart(4, '0')}`;
  const { rows } = await pool.query(
    "INSERT INTO customer (name, phone, address) VALUES ($1, $2, 'Test address') RETURNING customer_id",
    [name, phone],
  );
  return { id: rows[0].customer_id, phone };
}

// Books an order delivering `due` days from today (negative: in the past),
// then moves it to `status` the way the app will.
async function addOrder(customerId, { due = 3, status = 'booked', payment = 'unpaid', price = 3000, garments = 1 } = {}) {
  const { rows } = await pool.query(
    `CALL sp_create_order($1::int, 'new', NULL, CURRENT_DATE - 20, CURRENT_DATE + $2::int, $3::numeric, $4::varchar,
                          '[{"fabric_type": "Lawn", "color": "White"}]'::jsonb, $5::jsonb, NULL)`,
    [
      customerId,
      due,
      price,
      status === 'delivered' ? 'paid' : payment,
      JSON.stringify(Array.from({ length: garments }, () => ({ garment_type_id: garmentTypeId, fabric_index: 0 }))),
    ],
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

async function upcoming() {
  const res = await fetch(app.url('/api/orders/upcoming'));
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  return body;
}

const mineOf = (rows, mine) => rows.filter((row) => mine.includes(row.order_id));

test('open orders due in the next 7 days and overdue ones, soonest first, with the days left', async () => {
  const { id: customerId, phone } = await newCustomer('Upcoming Soon');
  const inSeven = await addOrder(customerId, { due: 7 });
  const inEight = await addOrder(customerId, { due: 8 });
  const today = await addOrder(customerId, { due: 0, status: 'stitching' });
  const overdue = await addOrder(customerId, { due: -4, status: 'ready', payment: 'advance' });
  const tomorrow = await addOrder(customerId, { due: 1, status: 'cutting' });
  // Same day as `tomorrow`: the lower order number first.
  const tomorrowToo = await addOrder(customerId, { due: 1 });
  const mine = [inSeven, inEight, today, overdue, tomorrow, tomorrowToo];

  const rows = mineOf(await upcoming(), mine);
  // Up to 7 days ahead, not 8; overdue ones first, then by delivery date.
  assert.deepEqual(
    rows.map((row) => [row.order_id, row.days_left, row.overdue]),
    [
      [overdue, -4, true],
      [today, 0, false],
      [tomorrow, 1, false],
      [tomorrowToo, 1, false],
      [inSeven, 7, false],
    ],
  );

  const row = rows.find((order) => order.order_id === overdue);
  assert.deepEqual(row, {
    order_id: overdue,
    order_type: 'new',
    customer_id: customerId,
    customer_name: 'Upcoming Soon',
    phone,
    main_account_id: null,
    main_account_name: null,
    order_date: row.order_date,
    delivery_date: row.delivery_date,
    days_left: -4,
    overdue: true,
    number_of_garments: 1,
    total_price: 3000,
    status: 'ready',
    payment_status: 'advance',
  });
  const { rows: dates } = await pool.query(
    "SELECT to_char(CURRENT_DATE - 20, 'YYYY-MM-DD') AS booked, to_char(CURRENT_DATE - 4, 'YYYY-MM-DD') AS due",
  );
  assert.deepEqual([row.order_date, row.delivery_date], [dates[0].booked, dates[0].due]);
});

test('delivered and cancelled orders are left out, however soon or late they were due', async () => {
  const { id: customerId } = await newCustomer('Upcoming Closed');
  const delivered = await addOrder(customerId, { due: -2, status: 'delivered' });
  const deliveredSoon = await addOrder(customerId, { due: 2, status: 'delivered' });
  const cancelled = await addOrder(customerId, { due: 3, status: 'cancelled' });
  const cancelledLate = await addOrder(customerId, { due: -1, status: 'cancelled' });
  const open = await addOrder(customerId, { due: 3 });

  const rows = mineOf(await upcoming(), [delivered, deliveredSoon, cancelled, cancelledLate, open]);
  assert.deepEqual(
    rows.map((row) => row.order_id),
    [open],
  );
});

test("a family member's order shows the family's phone and main account, and an alteration is marked", async () => {
  const main = await newCustomer('Upcoming Main');
  const member = await newCustomer('Upcoming Member', main.id);
  const memberOrder = await addOrder(member.id, { due: 2 });

  const original = await addOrder(main.id, { due: -10, status: 'delivered' });
  const { rows } = await pool.query(
    `CALL sp_create_order($1::int, 'alteration', $2::int, NULL, CURRENT_DATE + 5, 500, 'unpaid',
                          '[{"fabric_type": "Lawn", "color": "White"}]'::jsonb, $3::jsonb, NULL)`,
    [main.id, original, JSON.stringify([{ garment_type_id: garmentTypeId, fabric_index: 0 }])],
  );
  const alteration = rows[0].p_order_id;

  const listed = mineOf(await upcoming(), [memberOrder, original, alteration]);
  assert.deepEqual(
    listed.map((row) => [row.order_id, row.customer_name, row.phone, row.main_account_name, row.order_type]),
    [
      [memberOrder, 'Upcoming Member', main.phone, 'Upcoming Main', 'new'],
      [alteration, 'Upcoming Main', main.phone, null, 'alteration'],
    ],
  );
});

test('the list comes from vw_upcoming_orders', async () => {
  // The route reads the view, rather than repeating its rules.
  const source = await readFile(new URL('../src/routes/orders.js', import.meta.url), 'utf8');
  const route = source.slice(source.indexOf("router.get('/upcoming'"), source.indexOf("router.get('/:id'"));
  assert.match(route, /FROM\s+vw_upcoming_orders\s+u\s/);
  assert.doesNotMatch(route, /FROM\s+orders\b/);

  // The view and the API list the same open orders, in the same order.
  const { rows } = await pool.query('SELECT order_id FROM vw_upcoming_orders ORDER BY delivery_date, order_id');
  const view = rows.map((row) => row.order_id);
  const api = (await upcoming()).map((row) => row.order_id);
  // Other test files add orders meanwhile, so compare the orders both saw.
  const both = view.filter((orderId) => api.includes(orderId));
  assert.ok(both.length > 0);
  assert.deepEqual(
    api.filter((orderId) => both.includes(orderId)),
    both,
  );
});
