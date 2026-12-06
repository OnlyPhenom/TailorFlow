// US-6.3: view and search orders. Each test adds its own customers (phones
// 0300559xxxx, names starting "Listing"), and reads back only their orders,
// because other test files add orders to the same database at the same time.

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
  const type = await pool.query(
    "INSERT INTO garment_type (type_name) VALUES ('Listing Kurta') RETURNING garment_type_id",
  );
  garmentTypeId = type.rows[0].garment_type_id;
  const worker = await pool.query(
    "INSERT INTO worker (name, phone, role) VALUES ('Listing Cutter', '03005599001', 'cutter') RETURNING worker_id",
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
    return rows[0].customer_id;
  }
  phoneSuffix += 1;
  const phone = `0300559${String(phoneSuffix).padStart(4, '0')}`;
  const { rows } = await pool.query(
    "INSERT INTO customer (name, phone, address) VALUES ($1, $2, 'Test address') RETURNING customer_id",
    [name, phone],
  );
  return { id: rows[0].customer_id, phone };
}

// Books an order through sp_create_order, delivering `due` days from today
// (negative: in the past), then moves it to `status` the way the app will:
// garments for cutting and ready, cancel from booked, deliver from ready
// once paid.
async function addOrder(customerId, { due = 5, status = 'booked', payment = 'unpaid', price = 3000, garments = 1 } = {}) {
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

async function list(query = '') {
  const res = await fetch(app.url(`/api/orders${query}`));
  return { status: res.status, body: await res.json() };
}

// The ids of the listed orders that are among `mine`, in the listed order.
async function listed(query, mine) {
  const { status, body } = await list(query);
  assert.equal(status, 200, JSON.stringify(body));
  return body.filter((row) => mine.includes(row.order_id)).map((row) => row.order_id);
}

test('by default it shows open orders, sorted by delivery date, with what the list needs', async () => {
  const { id: customerId, phone } = await newCustomer('Listing Default');
  const inFive = await addOrder(customerId, { due: 5, payment: 'advance', price: 4500.5, garments: 2 });
  const tomorrow = await addOrder(customerId, { due: 1, status: 'cutting' });
  const overdue = await addOrder(customerId, { due: -2, status: 'ready' });
  const cancelled = await addOrder(customerId, { due: 3, status: 'cancelled' });
  const delivered = await addOrder(customerId, { due: -1, status: 'delivered' });
  const mine = [inFive, tomorrow, overdue, cancelled, delivered];

  assert.deepEqual(await listed('', mine), [overdue, tomorrow, inFive]);
  // An empty filter is the same as none.
  assert.deepEqual(await listed('?status=&payment=&due=&q=', mine), [overdue, tomorrow, inFive]);

  const { body } = await list(`?q=${phone}`);
  const row = body.find((order) => order.order_id === inFive);
  assert.deepEqual(row, {
    order_id: inFive,
    order_type: 'new',
    original_order_id: null,
    customer_id: customerId,
    customer_name: 'Listing Default',
    phone,
    main_account_id: null,
    main_account_name: null,
    order_date: row.order_date,
    delivery_date: row.delivery_date,
    days_left: 5,
    overdue: false,
    number_of_garments: 2,
    total_price: 4500.5,
    status: 'booked',
    payment_status: 'advance',
  });
  // Dates are sent as the database has them: 2026-12-07, not a time.
  const { rows } = await pool.query(
    `SELECT to_char(order_date, 'YYYY-MM-DD') AS order_date, to_char(delivery_date, 'YYYY-MM-DD') AS delivery_date
     FROM   orders WHERE order_id = $1`,
    [inFive],
  );
  assert.deepEqual([row.order_date, row.delivery_date], [rows[0].order_date, rows[0].delivery_date]);
});

test('the status filter: all, open, or one status', async () => {
  const { id: customerId } = await newCustomer('Listing Status');
  const booked = await addOrder(customerId, { due: 4 });
  const cutting = await addOrder(customerId, { due: 2, status: 'cutting' });
  const stitching = await addOrder(customerId, { due: 6, status: 'stitching' });
  const ready = await addOrder(customerId, { due: 1, status: 'ready' });
  const cancelled = await addOrder(customerId, { due: 3, status: 'cancelled' });
  const delivered = await addOrder(customerId, { due: -5, status: 'delivered' });
  const mine = [booked, cutting, stitching, ready, cancelled, delivered];

  assert.deepEqual(await listed('?status=open', mine), [ready, cutting, booked, stitching]);
  // All: the open ones first, then the closed ones, each by delivery date.
  assert.deepEqual(await listed('?status=all', mine), [ready, cutting, booked, stitching, delivered, cancelled]);
  assert.deepEqual(await listed('?status=booked', mine), [booked]);
  assert.deepEqual(await listed('?status=cutting', mine), [cutting]);
  assert.deepEqual(await listed('?status=stitching', mine), [stitching]);
  assert.deepEqual(await listed('?status=ready', mine), [ready]);
  assert.deepEqual(await listed('?status=delivered', mine), [delivered]);
  assert.deepEqual(await listed('?status=cancelled', mine), [cancelled]);

  for (const wrong of ['closed', 'Booked', 'not_started']) {
    assert.deepEqual(await list(`?status=${wrong}`), {
      status: 400,
      body: { error: 'Status must be open, all, booked, cutting, stitching, ready, delivered or cancelled.' },
    });
  }
  assert.equal((await list('?status=open&status=all')).status, 400);
});

test('the payment filter: unpaid, advance or paid', async () => {
  const { id: customerId } = await newCustomer('Listing Payment');
  const unpaid = await addOrder(customerId, { due: 1, payment: 'unpaid' });
  const advance = await addOrder(customerId, { due: 2, payment: 'advance' });
  const paid = await addOrder(customerId, { due: 3, payment: 'paid' });
  const paidDelivered = await addOrder(customerId, { due: -1, status: 'delivered' });
  const mine = [unpaid, advance, paid, paidDelivered];

  assert.deepEqual(await listed('?payment=unpaid', mine), [unpaid]);
  assert.deepEqual(await listed('?payment=advance', mine), [advance]);
  assert.deepEqual(await listed('?payment=paid', mine), [paid]);
  // Filters add up.
  assert.deepEqual(await listed('?payment=paid&status=all', mine), [paid, paidDelivered]);

  assert.deepEqual(await list('?payment=half'), {
    status: 400,
    body: { error: 'Payment must be unpaid, advance or paid.' },
  });
});

test('the due filter: today, this week (today and the next 7 days) and overdue', async () => {
  const { id: customerId } = await newCustomer('Listing Due');
  const lateTwo = await addOrder(customerId, { due: -2, status: 'stitching' });
  const today = await addOrder(customerId, { due: 0 });
  const inSeven = await addOrder(customerId, { due: 7 });
  const inEight = await addOrder(customerId, { due: 8 });
  const lateDelivered = await addOrder(customerId, { due: -3, status: 'delivered' });
  const lateCancelled = await addOrder(customerId, { due: 0, status: 'cancelled' });
  const mine = [lateTwo, today, inSeven, inEight, lateDelivered, lateCancelled];

  assert.deepEqual(await listed('?due=today', mine), [today]);
  assert.deepEqual(await listed('?due=week', mine), [today, inSeven]);
  assert.deepEqual(await listed('?due=overdue', mine), [lateTwo]);
  // A delivered or cancelled order is never overdue, even when all are shown.
  assert.deepEqual(await listed('?due=overdue&status=all', mine), [lateTwo]);
  assert.deepEqual(await listed('?due=today&status=all', mine), [today, lateCancelled]);

  for (const wrong of ['tomorrow', 'toString', 'constructor']) {
    assert.deepEqual(await list(`?due=${wrong}`), { status: 400, body: { error: 'Due must be today, week or overdue.' } });
  }
});

test('overdue orders are marked, with the days left counted by the database', async () => {
  const { id: customerId, phone } = await newCustomer('Listing Overdue');
  const late = await addOrder(customerId, { due: -4 });
  const today = await addOrder(customerId, { due: 0 });
  const lateDelivered = await addOrder(customerId, { due: -6, status: 'delivered' });

  const { body } = await list(`?q=${phone}&status=all`);
  const byId = Object.fromEntries(body.map((row) => [row.order_id, row]));
  assert.deepEqual([byId[late].overdue, byId[late].days_left], [true, -4]);
  assert.deepEqual([byId[today].overdue, byId[today].days_left], [false, 0]);
  assert.deepEqual([byId[lateDelivered].overdue, byId[lateDelivered].days_left], [false, -6]);
});

test('search by order number, phone or customer name; a family member is found by both', async () => {
  const main = await newCustomer('Listing Searchmain');
  const member = await newCustomer('Listing Kidsearch', main.id);
  const mainOrder = await addOrder(main.id, { due: 9 });
  const memberOrder = await addOrder(member, { due: 2 });
  const mine = [mainOrder, memberOrder];

  // The family's phone finds both people's orders, typed with or without a dash or spaces.
  assert.deepEqual(await listed(`?q=${main.phone}`, mine), [memberOrder, mainOrder]);
  const dashed = `${main.phone.slice(0, 4)}-${main.phone.slice(4)}`;
  assert.deepEqual(await listed(`?q=${encodeURIComponent(dashed)}`, mine), [memberOrder, mainOrder]);
  assert.deepEqual(await listed(`?q=${encodeURIComponent(` ${main.phone.slice(-6)} `)}`, mine), [memberOrder, mainOrder]);

  // The family member's order shows the family's phone and the main account.
  const { body } = await list(`?q=${main.phone}`);
  const row = body.find((order) => order.order_id === memberOrder);
  assert.deepEqual(
    [row.customer_name, row.phone, row.main_account_id, row.main_account_name],
    ['Listing Kidsearch', main.phone, main.id, 'Listing Searchmain'],
  );

  // Part of a name, any capitals. Each name finds that person's orders only.
  assert.deepEqual(await listed('?q=kidSEARCH', mine), [memberOrder]);
  assert.deepEqual(await listed('?q=%20searchmain%20', mine), [mainOrder]);
  assert.deepEqual(await listed('?q=listing%20s', mine), [mainOrder]);

  // An order number, with or without #, comes first, before orders whose
  // phone has those digits, even ones due sooner.
  const { rows } = await pool.query(
    "INSERT INTO customer (name, phone, address) VALUES ('Listing Digits', $1, 'Test address') RETURNING customer_id",
    [`0399${String(mainOrder).padStart(7, '0')}`],
  );
  const phoneMatch = await addOrder(rows[0].customer_id, { due: 1 });
  for (const typed of [String(mainOrder), `#${mainOrder}`, `# ${mainOrder}`]) {
    assert.deepEqual(await listed(`?q=${encodeURIComponent(typed)}`, [...mine, phoneMatch]), [mainOrder, phoneMatch], typed);
  }

  // Search and filters add up.
  assert.deepEqual(await listed(`?q=${main.phone}&due=week`, mine), [memberOrder]);
});

test('% and _ are searched for as themselves, and the search is at most 100 characters', async () => {
  const { id: customerId } = await newCustomer('Listing 100% Sure_Thing');
  const order = await addOrder(customerId);
  assert.deepEqual(await listed('?q=100%25%20sure_', [order]), [order]);
  // Only names with a % or _ in them, not every name.
  for (const sign of ['%', '_']) {
    const { body } = await list(`?q=${encodeURIComponent(sign)}`);
    assert.ok(body.some((row) => row.order_id === order));
    assert.deepEqual(body.filter((row) => !row.customer_name.includes(sign)), []);
  }

  assert.deepEqual(await list(`?q=${'a'.repeat(101)}`), {
    status: 400,
    body: { error: 'Search must be at most 100 characters.' },
  });
  assert.equal((await list(`?q=${'a'.repeat(100)}`)).status, 200);
  assert.deepEqual(await list('?q=a&q=b'), { status: 400, body: { error: 'Search must be text.' } });
});

test('with no match, the list is empty', async () => {
  assert.deepEqual(await list('?q=Nobody%20Listing%20Zzqx'), { status: 200, body: [] });
  assert.deepEqual(await list('?q=99999999&status=all'), { status: 200, body: [] });
});
