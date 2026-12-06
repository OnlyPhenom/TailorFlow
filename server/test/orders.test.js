// US-6.1: create an order, and US-6.2: create an alteration order. Each
// test adds its own customers (phones 0300558xxxx), and the file adds its
// own garment types, options and worker, so the tests don't depend on each
// other or on other test files.

import './env.js';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { startApp } from './helpers.js';

let app;
// { id, options: { Band: option_id, ... } }
const kurta = { options: {} };
const trouser = { options: {} };
const shirt = { options: {} };

async function addType(type, name, options) {
  const { rows } = await pool.query('INSERT INTO garment_type (type_name) VALUES ($1) RETURNING garment_type_id', [
    name,
  ]);
  type.id = rows[0].garment_type_id;
  for (const [category, optionName] of options) {
    const added = await pool.query(
      'INSERT INTO customization_option (garment_type_id, category, option_name) VALUES ($1, $2, $3) RETURNING option_id',
      [type.id, category, optionName],
    );
    type.options[optionName] = added.rows[0].option_id;
  }
}

before(async () => {
  app = await startApp(createApp);
  await addType(kurta, 'Order Kurta', [
    ['Collar', 'Band'],
    ['Collar', 'Shirt collar'],
    ['Cuff', 'Round'],
    ['Cuff', 'Square'],
  ]);
  await addType(trouser, 'Order Trouser', []);
  await addType(shirt, 'Order Shirt', [['Pocket', 'One pocket']]);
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
  const { rows } = await pool.query(
    "INSERT INTO customer (name, phone, address) VALUES ($1, $2, 'Test address') RETURNING customer_id",
    [name, `0300558${String(phoneSuffix).padStart(4, '0')}`],
  );
  return rows[0].customer_id;
}

async function call(method, path, body) {
  const res = await fetch(app.url(path), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

// A complete order, with any part replaced.
const order = (customerId, changes = {}) => ({
  customer_id: customerId,
  delivery_date: '2026-12-20',
  total_price: 4500,
  payment_status: 'unpaid',
  fabrics: [{ fabric_type: 'Lawn', color: 'White' }],
  garments: [{ garment_type_id: kurta.id, fabric_index: 0 }],
  ...changes,
});
const book = (body) => call('POST', '/api/orders', body);

async function ordersOf(customerId) {
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM orders WHERE customer_id = $1', [customerId]);
  return rows[0].n;
}

async function today() {
  return (await pool.query("SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS d")).rows[0].d;
}

// Sends each body, expecting each to be refused with its message, and
// checks nothing was saved for the customer.
async function refuses(customerId, cases) {
  for (const [body, status, message] of cases) {
    const reply = await book(body);
    assert.equal(reply.status, status, `${JSON.stringify(body)}: ${reply.body.error}`);
    assert.equal(reply.body.error, message);
  }
  assert.equal(await ordersOf(customerId), 0, 'a refused order must save nothing');
}

test('books an order with its fabrics, garments, options and notes; it starts as booked', async () => {
  const customerId = await newCustomer('Order Faisal');
  const reply = await book({
    customer_id: customerId,
    order_date: '2026-12-05',
    delivery_date: '2026-12-15',
    total_price: 9500,
    payment_status: 'advance',
    fabrics: [
      { fabric_type: ' Lawn ', color: 'White' },
      { fabric_type: 'Cotton', color: 'Navy blue' },
    ],
    garments: [
      { garment_type_id: kurta.id, fabric_index: 0, option_ids: [kurta.options.Band, kurta.options.Round], notes: ' Loose fit ' },
      { garment_type_id: trouser.id, fabric_index: 1, notes: '' },
      // No options at all (decision D2), and a second garment from fabric 2.
      { garment_type_id: kurta.id, fabric_index: 1, option_ids: [] },
    ],
  });
  assert.equal(reply.status, 201, reply.body.error);
  const orderId = reply.body.order_id;
  assert.ok(Number.isInteger(orderId));
  assert.deepEqual(Object.keys(reply.body), ['order_id']);

  const saved = await pool.query(
    `SELECT customer_id, order_type, original_order_id, to_char(order_date, 'YYYY-MM-DD') AS order_date,
            to_char(delivery_date, 'YYYY-MM-DD') AS delivery_date, total_price::float AS total_price,
            payment_status, status, number_of_garments
     FROM orders WHERE order_id = $1`,
    [orderId],
  );
  assert.deepEqual(saved.rows[0], {
    customer_id: customerId,
    order_type: 'new',
    original_order_id: null,
    order_date: '2026-12-05',
    delivery_date: '2026-12-15',
    total_price: 9500,
    payment_status: 'advance',
    status: 'booked',
    number_of_garments: 3,
  });

  const garments = await pool.query(
    `SELECT f.fabric_type, f.color, g.garment_type_id, g.worker_id, g.status, g.notes,
            COALESCE((SELECT array_agg(gc.option_id ORDER BY gc.option_id)
                      FROM garment_customization gc WHERE gc.garment_id = g.garment_id), '{}') AS options
     FROM garment g JOIN fabric f ON f.fabric_id = g.fabric_id
     WHERE f.order_id = $1 ORDER BY g.garment_id`,
    [orderId],
  );
  assert.deepEqual(garments.rows, [
    {
      fabric_type: 'Lawn',
      color: 'White',
      garment_type_id: kurta.id,
      worker_id: null,
      status: 'not_started',
      notes: 'Loose fit',
      options: [kurta.options.Band, kurta.options.Round].sort((a, b) => a - b),
    },
    { fabric_type: 'Cotton', color: 'Navy blue', garment_type_id: trouser.id, worker_id: null, status: 'not_started', notes: null, options: [] },
    { fabric_type: 'Cotton', color: 'Navy blue', garment_type_id: kurta.id, worker_id: null, status: 'not_started', notes: null, options: [] },
  ]);
  const fabrics = await pool.query('SELECT count(*)::int AS n FROM fabric WHERE order_id = $1', [orderId]);
  assert.equal(fabrics.rows[0].n, 2);

  // The profile lists it as booked.
  const profile = await call('GET', `/api/customers/${customerId}`);
  assert.deepEqual(
    profile.body.orders.map((o) => [o.order_id, o.status, o.payment_status, o.number_of_garments]),
    [[orderId, 'booked', 'advance', 3]],
  );
});

test('the order is for one person: a family member gets an order of their own', async () => {
  const mainId = await newCustomer('Order Main');
  const memberId = await newCustomer('Order Member', mainId);
  const reply = await book(order(memberId));
  assert.equal(reply.status, 201, reply.body.error);

  const saved = await pool.query('SELECT customer_id FROM orders WHERE order_id = $1', [reply.body.order_id]);
  assert.equal(saved.rows[0].customer_id, memberId);
  assert.equal(await ordersOf(mainId), 0);
  assert.equal((await call('GET', `/api/customers/${mainId}`)).body.orders.length, 0);
  assert.equal((await call('GET', `/api/customers/${memberId}`)).body.orders.length, 1);

  const unknown = await book(order(999999));
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, 'Customer not found.');
  for (const wrong of [undefined, 'abc', 0, -1, [mainId]]) {
    const refused = await book(order(wrong));
    assert.equal(refused.status, 400, JSON.stringify(wrong));
    assert.equal(refused.body.error, 'Customer must be a positive whole number.');
  }
});

test("the order date defaults to today; the delivery date is required and can't be before the order date", async () => {
  const customerId = await newCustomer('Order Dates');
  const date = await today();

  // No order date: today. Delivery on the same day is fine.
  const sameDay = await book(order(customerId, { delivery_date: date }));
  assert.equal(sameDay.status, 201, sameDay.body.error);
  const saved = await pool.query(
    "SELECT to_char(order_date, 'YYYY-MM-DD') AS order_date FROM orders WHERE order_id = $1",
    [sameDay.body.order_id],
  );
  assert.equal(saved.rows[0].order_date, date);
  const before = await ordersOf(customerId);

  const wrongWay = 'The delivery date must be on or after the order date.';
  const cases = [
    [order(customerId, { delivery_date: undefined }), 'Delivery date is required.'],
    [order(customerId, { delivery_date: '' }), 'Delivery date is required.'],
    [order(customerId, { delivery_date: '20-12-2026' }), 'Delivery date must be a date like 2026-12-10.'],
    [order(customerId, { delivery_date: '2026-02-30' }), 'Delivery date must be a date like 2026-12-10.'],
    [order(customerId, { order_date: '2026-13-01' }), 'Order date must be a date like 2026-12-10.'],
    [order(customerId, { order_date: '2026-12-10', delivery_date: '2026-12-09' }), wrongWay],
    // Without an order date, today is the order date.
    [order(customerId, { delivery_date: '2020-01-01' }), wrongWay],
  ];
  for (const [body, message] of cases) {
    const reply = await book(body);
    assert.equal(reply.status, 400, `${JSON.stringify(body)}: ${reply.body.error}`);
    assert.equal(reply.body.error, message);
  }
  assert.equal(await ordersOf(customerId), before);

  // An order date in the past, as typed by the tailor, is kept.
  const typed = await book(order(customerId, { order_date: '2026-11-30', delivery_date: '2026-11-30' }));
  assert.equal(typed.status, 201, typed.body.error);
});

test('the tailor types the price (0 or more) and picks the payment status: unpaid, advance or paid', async () => {
  const customerId = await newCustomer('Order Price');
  const payment = 'Payment must be unpaid, advance or paid.';
  await refuses(customerId, [
    [order(customerId, { total_price: undefined }), 400, 'Enter the price.'],
    [order(customerId, { total_price: null }), 400, 'Enter the price.'],
    [order(customerId, { total_price: ' ' }), 400, 'Enter the price.'],
    [order(customerId, { total_price: -1 }), 400, "The price can't be negative."],
    [order(customerId, { total_price: '-250' }), 400, "The price can't be negative."],
    [order(customerId, { total_price: 'abc' }), 400, 'The price must be a number, like 4500.'],
    [order(customerId, { total_price: '1e3' }), 400, 'The price must be a number, like 4500.'],
    [order(customerId, { total_price: true }), 400, 'The price must be a number, like 4500.'],
    [order(customerId, { total_price: [500] }), 400, 'The price must be a number, like 4500.'],
    [order(customerId, { total_price: 12.345 }), 400, 'The price can have at most 2 decimal places.'],
    [order(customerId, { total_price: 100000000 }), 400, 'The price must be less than 100,000,000.'],
    [order(customerId, { payment_status: undefined }), 400, payment],
    [order(customerId, { payment_status: 'partial' }), 400, payment],
    [order(customerId, { payment_status: 'PAID' }), 400, payment],
  ]);

  const accepted = [
    [0, 'unpaid', 0],
    [' 4500.50 ', 'advance', 4500.5],
    [12000, 'paid', 12000],
  ];
  for (const [typed, status, stored] of accepted) {
    const reply = await book(order(customerId, { total_price: typed, payment_status: status }));
    assert.equal(reply.status, 201, reply.body.error);
    const { rows } = await pool.query(
      'SELECT total_price::float AS price, payment_status FROM orders WHERE order_id = $1',
      [reply.body.order_id],
    );
    assert.deepEqual(rows[0], { price: stored, payment_status: status });
  }
});

test('at least one fabric (type and colour) and one garment; every fabric is used by a garment', async () => {
  const customerId = await newCustomer('Order Fabrics');
  const garment = { garment_type_id: kurta.id, fabric_index: 0 };
  await refuses(customerId, [
    [order(customerId, { fabrics: [] }), 400, 'Add at least one fabric to the order.'],
    [order(customerId, { fabrics: undefined }), 400, 'Add at least one fabric to the order.'],
    [order(customerId, { fabrics: 'Lawn' }), 400, 'Fabrics must be a list.'],
    [order(customerId, { fabrics: ['Lawn'] }), 400, 'Fabric 1 needs a type and a colour.'],
    [order(customerId, { fabrics: [{ fabric_type: ' ', color: 'White' }] }), 400, 'Fabric 1 type is required.'],
    [
      order(customerId, { fabrics: [{ fabric_type: 'Lawn', color: 'White' }, { fabric_type: 'Silk' }] }),
      400,
      'Fabric 2 colour is required.',
    ],
    [order(customerId, { fabrics: [{ fabric_type: 'L'.repeat(51), color: 'White' }] }), 400, 'Fabric 1 type must be at most 50 characters.'],
    [order(customerId, { fabrics: [{ fabric_type: 'Lawn', color: 'W'.repeat(31) }] }), 400, 'Fabric 1 colour must be at most 30 characters.'],
    [order(customerId, { garments: [] }), 400, 'Add at least one garment to the order.'],
    [order(customerId, { garments: undefined }), 400, 'Add at least one garment to the order.'],
    [
      order(customerId, {
        fabrics: [
          { fabric_type: 'Lawn', color: 'White' },
          { fabric_type: 'Silk', color: 'Red' },
        ],
        garments: [garment],
      }),
      400,
      "Fabric 2 (Silk, Red) isn't used by any garment. Choose it for a garment, or remove it.",
    ],
  ]);
});

test('each garment has a type, a fabric from this order, options of its type (one per category) and notes', async () => {
  const customerId = await newCustomer('Order Garments');
  const with1 = (garment) => order(customerId, { garments: [garment] });
  const { Band, Round, Square } = kurta.options;
  const other = shirt.options['One pocket'];
  await refuses(customerId, [
    [with1('Kurta'), 400, 'Garment 1 needs a type and a fabric.'],
    [with1({ fabric_index: 0 }), 400, 'Choose a type for garment 1.'],
    [with1({ garment_type_id: 'abc', fabric_index: 0 }), 400, 'Garment 1 type must be a positive whole number.'],
    [with1({ garment_type_id: 999999, fabric_index: 0 }), 404, 'The garment type of garment 1 was not found.'],
    [with1({ garment_type_id: kurta.id }), 400, 'Choose a fabric for garment 1.'],
    [with1({ garment_type_id: kurta.id, fabric_index: 1 }), 400, 'Garment 1 must use one of the fabrics added to this order.'],
    [with1({ garment_type_id: kurta.id, fabric_index: -1 }), 400, 'Garment 1 must use one of the fabrics added to this order.'],
    [with1({ garment_type_id: kurta.id, fabric_index: '0' }), 400, 'Garment 1 must use one of the fabrics added to this order.'],
    [with1({ garment_type_id: kurta.id, fabric_index: 0.5 }), 400, 'Garment 1 must use one of the fabrics added to this order.'],
    [with1({ garment_type_id: kurta.id, fabric_index: 0, option_ids: Band }), 400, 'Garment 1 options must be a list.'],
    [with1({ garment_type_id: kurta.id, fabric_index: 0, option_ids: ['x'] }), 400, 'Garment 1 option must be a positive whole number.'],
    [
      with1({ garment_type_id: kurta.id, fabric_index: 0, option_ids: [other] }),
      400,
      `Garment 1: option ${other} is not one of the Order Kurta options.`,
    ],
    [with1({ garment_type_id: kurta.id, fabric_index: 0, option_ids: [Band, Band] }), 400, 'Garment 1: Band is chosen twice.'],
    [
      with1({ garment_type_id: kurta.id, fabric_index: 0, option_ids: [Band, Round, Square] }),
      400,
      'Garment 1 can have only one Cuff option: Round or Square, not both.',
    ],
    [
      with1({ garment_type_id: kurta.id, fabric_index: 0, notes: 'n'.repeat(1001) }),
      400,
      'Garment 1 notes must be at most 1000 characters.',
    ],
    [with1({ garment_type_id: kurta.id, fabric_index: 0, notes: 5 }), 400, 'Garment 1 notes must be text.'],
    // The second garment is named in the message.
    [
      order(customerId, {
        garments: [
          { garment_type_id: kurta.id, fabric_index: 0 },
          { garment_type_id: trouser.id, fabric_index: 0, option_ids: [Band] },
        ],
      }),
      400,
      `Garment 2: option ${Band} is not one of the Order Trouser options.`,
    ],
  ]);
});

test('the order is saved in one CALL to sp_create_order (decision D13)', async () => {
  const customerId = await newCustomer('Order Proof');
  // Logs the statement and transaction each new row was inserted by. Other
  // test files add orders at the same time, so only the rows of this
  // customer's order's transaction are read back. A log left by a run that
  // was stopped part-way is removed first.
  await pool.query('DROP TABLE IF EXISTS test_order_log');
  await pool.query('CREATE TABLE test_order_log (tbl TEXT, new_row JSONB, statement TEXT, xact BIGINT)');
  await pool.query(`
    CREATE FUNCTION test_log_order() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      INSERT INTO test_order_log VALUES (TG_TABLE_NAME, to_jsonb(NEW), current_query(), txid_current());
      RETURN NEW;
    END $$`);
  const tables = ['orders', 'fabric', 'garment', 'garment_customization'];
  for (const table of tables) {
    await pool.query(
      `CREATE TRIGGER test_log_order AFTER INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION test_log_order()`,
    );
  }
  let reply;
  let rows;
  try {
    reply = await book(
      order(customerId, {
        fabrics: [
          { fabric_type: 'Lawn', color: 'White' },
          { fabric_type: 'Cotton', color: 'Grey' },
        ],
        garments: [
          { garment_type_id: kurta.id, fabric_index: 0, option_ids: [kurta.options.Band, kurta.options.Round] },
          { garment_type_id: trouser.id, fabric_index: 1 },
        ],
      }),
    );
    assert.equal(reply.status, 201, reply.body.error);
  } finally {
    for (const table of tables) await pool.query(`DROP TRIGGER test_log_order ON ${table}`);
    await pool.query('DROP FUNCTION test_log_order()');
  }
  try {
    ({ rows } = await pool.query(
      `SELECT tbl, statement, xact FROM test_order_log
       WHERE xact = (SELECT xact FROM test_order_log WHERE tbl = 'orders' AND (new_row ->> 'customer_id')::int = $1)`,
      [customerId],
    ));
  } finally {
    await pool.query('DROP TABLE test_order_log');
  }

  // 1 order, 2 fabrics, 2 garments and 2 options, all from one CALL in one transaction.
  assert.deepEqual(rows.map((r) => r.tbl).sort(), [
    'fabric',
    'fabric',
    'garment',
    'garment',
    'garment_customization',
    'garment_customization',
    'orders',
  ]);
  assert.equal(new Set(rows.map((r) => r.statement)).size, 1);
  assert.match(rows[0].statement, /^CALL sp_create_order\(/);
});

test('if the database refuses part-way, nothing is saved and its message is passed on', async () => {
  const customerId = await newCustomer('Order Refused');
  // For this test only: the database refuses the second garment, after the
  // order, both fabrics and the first garment were already added.
  const marker = 'test: refuse this garment';
  await pool.query(`
    CREATE FUNCTION test_refuse_garment() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.notes = 'test: refuse this garment' THEN
        RAISE EXCEPTION 'This garment can''t be added.';
      END IF;
      RETURN NEW;
    END $$`);
  await pool.query(
    'CREATE TRIGGER test_refuse_garment BEFORE INSERT ON garment FOR EACH ROW EXECUTE FUNCTION test_refuse_garment()',
  );
  let reply;
  try {
    reply = await book(
      order(customerId, {
        fabrics: [
          { fabric_type: 'Refused lawn', color: 'White' },
          { fabric_type: 'Refused silk', color: 'Red' },
        ],
        garments: [
          { garment_type_id: kurta.id, fabric_index: 0, option_ids: [kurta.options.Band] },
          { garment_type_id: trouser.id, fabric_index: 1, notes: marker },
        ],
      }),
    );
  } finally {
    await pool.query('DROP TRIGGER test_refuse_garment ON garment');
    await pool.query('DROP FUNCTION test_refuse_garment()');
  }
  assert.equal(reply.status, 409);
  assert.equal(reply.body.error, "This garment can't be added.");

  assert.equal(await ordersOf(customerId), 0);
  const fabrics = await pool.query('SELECT count(*)::int AS n FROM fabric WHERE fabric_type LIKE $1', ['Refused %']);
  assert.equal(fabrics.rows[0].n, 0);
});

// US-6.2: alteration orders.

// Hands an order over: every garment completed (by this file's worker),
// paid, then delivered.
let workerId;
async function deliver(orderId) {
  if (!workerId) {
    const { rows } = await pool.query(
      "INSERT INTO worker (name, phone, role) VALUES ('Order Stitcher', '03005589001', 'stitcher') RETURNING worker_id",
    );
    workerId = rows[0].worker_id;
  }
  await pool.query(
    `UPDATE garment SET worker_id = $1, status = 'completed'
     WHERE  fabric_id IN (SELECT fabric_id FROM fabric WHERE order_id = $2)`,
    [workerId, orderId],
  );
  await pool.query("UPDATE orders SET payment_status = 'paid', status = 'delivered' WHERE order_id = $1", [orderId]);
}

async function bookFor(customerId, changes) {
  const reply = await book(order(customerId, changes));
  assert.equal(reply.status, 201, reply.body.error);
  return reply.body.order_id;
}

const savedOrder = async (orderId) =>
  (
    await pool.query(
      `SELECT customer_id, order_type, original_order_id, to_char(order_date, 'YYYY-MM-DD') AS order_date,
              to_char(delivery_date, 'YYYY-MM-DD') AS delivery_date, total_price::float AS total_price,
              payment_status, status, number_of_garments
       FROM orders WHERE order_id = $1`,
      [orderId],
    )
  ).rows[0];

test('an alteration of a delivered order has its own dates, price and payment, and the original lists it', async () => {
  const customerId = await newCustomer('Order Altered');
  const originalId = await bookFor(customerId, {
    order_date: '2026-11-20',
    delivery_date: '2026-11-30',
    total_price: 6000,
    payment_status: 'paid',
  });
  await deliver(originalId);
  const before = await savedOrder(originalId);

  const reply = await book(
    order(customerId, {
      original_order_id: originalId,
      order_date: '2026-12-06',
      delivery_date: '2026-12-09',
      total_price: 800,
      payment_status: 'unpaid',
      fabrics: [{ fabric_type: 'Lawn', color: 'White' }],
      garments: [{ garment_type_id: kurta.id, fabric_index: 0, notes: 'Take in the sleeves' }],
    }),
  );
  assert.equal(reply.status, 201, reply.body.error);
  const alterationId = reply.body.order_id;
  assert.deepEqual(await savedOrder(alterationId), {
    customer_id: customerId,
    order_type: 'alteration',
    original_order_id: originalId,
    order_date: '2026-12-06',
    delivery_date: '2026-12-09',
    total_price: 800,
    payment_status: 'unpaid',
    status: 'booked',
    number_of_garments: 1,
  });
  // The original order is not changed.
  assert.deepEqual(await savedOrder(originalId), before);

  // A second alteration of the same order is fine too; the original lists
  // both, each with its own dates and status.
  const secondId = await bookFor(customerId, {
    original_order_id: String(originalId),
    order_date: '2026-12-07',
    delivery_date: '2026-12-12',
  });
  const original = await call('GET', `/api/orders/${originalId}`);
  assert.deepEqual(original.body.alterations, [
    { order_id: alterationId, order_date: '2026-12-06', delivery_date: '2026-12-09', status: 'booked' },
    { order_id: secondId, order_date: '2026-12-07', delivery_date: '2026-12-12', status: 'booked' },
  ]);
  const alteration = await call('GET', `/api/orders/${alterationId}`);
  assert.equal(alteration.body.order_type, 'alteration');
  assert.equal(alteration.body.original_order_id, originalId);
});

test('only a delivered order of the same customer can be the original', async () => {
  const mainId = await newCustomer('Order Alter Main');
  const memberId = await newCustomer('Order Alter Member', mainId);
  const otherId = await newCustomer('Order Alter Other');

  const delivered = await bookFor(mainId);
  await deliver(delivered);
  const open = await bookFor(mainId);
  const cancelled = await bookFor(mainId);
  await pool.query("UPDATE orders SET status = 'cancelled' WHERE order_id = $1", [cancelled]);
  // An alteration that is itself delivered can be altered again.
  const alteration = await bookFor(mainId, { original_order_id: delivered });
  await deliver(alteration);

  const cases = [
    // Another customer's order, even the main account of a family member's.
    [otherId, delivered, 409, `Order ${delivered} belongs to a different customer, so it can't be altered for this one.`],
    [memberId, delivered, 409, `Order ${delivered} belongs to a different customer, so it can't be altered for this one.`],
    // The customer is checked first, so another customer's open order says so too.
    [otherId, open, 409, `Order ${open} belongs to a different customer, so it can't be altered for this one.`],
    // An order that isn't delivered.
    [mainId, open, 409, `Only delivered orders can be altered. Order ${open} is still booked.`],
    [mainId, cancelled, 409, `Only delivered orders can be altered. Order ${cancelled} was cancelled.`],
    // An order that doesn't exist, or isn't an order number.
    [mainId, 999999999, 404, 'Original order not found.'],
    [mainId, 'abc', 400, 'Original order must be a positive whole number.'],
    [mainId, 0, 400, 'Original order must be a positive whole number.'],
    [mainId, '', 400, 'Original order must be a positive whole number.'],
  ];
  const countsBefore = [await ordersOf(mainId), await ordersOf(memberId), await ordersOf(otherId)];
  for (const [customerId, originalId, status, message] of cases) {
    const reply = await book(order(customerId, { original_order_id: originalId }));
    assert.equal(reply.status, status, `${customerId}/${originalId}: ${reply.body.error}`);
    assert.equal(reply.body.error, message);
  }
  assert.deepEqual([await ordersOf(mainId), await ordersOf(memberId), await ordersOf(otherId)], countsBefore);

  // The database enforces the same rules if the API is bypassed.
  const callProcedure = (customerId, originalId) =>
    pool.query(
      `CALL sp_create_order($1::int, 'alteration', $2::int, NULL, '2026-12-20', 0, 'unpaid',
         '[{"fabric_type":"Lawn","color":"White"}]'::jsonb, $3::jsonb, NULL)`,
      [customerId, originalId, JSON.stringify([{ garment_type_id: kurta.id, fabric_index: 0 }])],
    );
  await assert.rejects(callProcedure(otherId, delivered), { message: cases[0][3] });
  await assert.rejects(callProcedure(mainId, open), { message: cases[3][3] });

  assert.equal((await savedOrder(await bookFor(mainId, { original_order_id: alteration }))).original_order_id, alteration);
  // Without an original it is a new order, as before.
  assert.equal((await savedOrder(await bookFor(mainId, { original_order_id: null }))).order_type, 'new');
});
