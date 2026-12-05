// US-1.3: the stored procedures save a whole set of rows in one call, or
// nothing at all. They are called here the way the app will call them.
// Tests that save something roll it back, so the sample data stays the same.

import './env.js';

import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { pool } from '../src/db.js';

after(async () => {
  await pool.end();
});

const CREATE_ORDER = 'CALL sp_create_order($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL)';
const RECORD_MEASUREMENTS = 'CALL sp_record_measurements($1, $2, NULL)';

const USMAN = 4; // a main account in the sample data
const inAWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

// Sample ids: garment type 1 is Shalwar Kameez (options 9 = Collar: None,
// 2 = Daman: Round), type 2 is Kurta (options 14 = Placket: Buttoned,
// 17 = Collar: Band, 16 = Collar: Round neck).
const fabrics = [
  { fabric_type: 'Lawn', color: 'White' },
  { fabric_type: 'Cotton', color: 'Grey' },
];

function orderArgs(garments) {
  return [USMAN, 'new', null, null, inAWeek, 6500, 'advance', JSON.stringify(fabrics), JSON.stringify(garments)];
}

// Runs fn(client) inside a transaction that is always rolled back.
async function thenRollBack(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    return await fn(client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

// Usman's rows only. The other test files run at the same time against the
// same database and add orders and measurements of their own, so a count
// over a whole table could change in the middle of a test.
async function rowCounts(client) {
  const { rows } = await client.query(
    `SELECT (SELECT count(*) FROM orders o WHERE o.customer_id = $1) AS orders,
            (SELECT count(*) FROM fabric f JOIN orders o ON o.order_id = f.order_id
             WHERE o.customer_id = $1) AS fabrics,
            (SELECT count(*) FROM garment g JOIN fabric f ON f.fabric_id = g.fabric_id
             JOIN orders o ON o.order_id = f.order_id WHERE o.customer_id = $1) AS garments,
            (SELECT count(*) FROM garment_customization gc JOIN garment g ON g.garment_id = gc.garment_id
             JOIN fabric f ON f.fabric_id = g.fabric_id
             JOIN orders o ON o.order_id = f.order_id WHERE o.customer_id = $1) AS options`,
    [USMAN],
  );
  return rows[0];
}

test('sp_create_order saves the order, its fabrics, garments and options in one call', async () => {
  await thenRollBack(async (client) => {
    const garments = [
      { garment_type_id: 1, fabric_index: 0, option_ids: [9, 2] },
      { garment_type_id: 1, fabric_index: 0, notes: 'Same as the first' },
      { garment_type_id: 2, fabric_index: 1, option_ids: [14, 17] },
    ];
    const { rows } = await client.query(CREATE_ORDER, orderArgs(garments));
    const orderId = rows[0].p_order_id;
    assert.ok(orderId > 0);

    const saved = await client.query(
      `SELECT o.status, o.number_of_garments,
              (SELECT count(*) FROM fabric f WHERE f.order_id = o.order_id) AS fabrics,
              (SELECT count(*) FROM garment g JOIN fabric f ON f.fabric_id = g.fabric_id
               WHERE f.order_id = o.order_id) AS garments,
              (SELECT count(*) FROM garment_customization gc
               JOIN garment g ON g.garment_id = gc.garment_id
               JOIN fabric f  ON f.fabric_id  = g.fabric_id
               WHERE f.order_id = o.order_id) AS options
       FROM orders o WHERE o.order_id = $1`,
      [orderId],
    );
    assert.deepEqual(saved.rows[0], { status: 'booked', number_of_garments: 3, fabrics: 2, garments: 3, options: 4 });
  });
});

// Each order below breaks a rule only at the end, after the order, its
// fabrics and some garments have already been inserted inside the call.
const failingOrders = [
  {
    name: 'an option of the last garment is not offered for its type',
    garments: [
      { garment_type_id: 1, fabric_index: 0, option_ids: [9] },
      { garment_type_id: 1, fabric_index: 1, option_ids: [16] },
    ],
    message: /^Option 16 is not offered/,
  },
  {
    name: 'a fabric is left unused',
    garments: [{ garment_type_id: 1, fabric_index: 0, option_ids: [9] }],
    message: /^Every fabric added to the order must be used/,
  },
];

for (const { name, garments, message } of failingOrders) {
  test(`sp_create_order saves nothing when ${name}`, async () => {
    const before = await rowCounts(pool);
    // pool.query runs the CALL on its own, outside any transaction of ours,
    // exactly as a single request from the app would.
    await assert.rejects(pool.query(CREATE_ORDER, orderArgs(garments)), { message });
    assert.deepEqual(await rowCounts(pool), before);
  });
}

test('sp_record_measurements saves a set in one call and skips blank values', async () => {
  await thenRollBack(async (client) => {
    const values = [
      { garment_measurement_id: 2, value: 41 },
      { garment_measurement_id: 3, value: 36.5, unit: 'in' },
      { garment_measurement_id: 4, value: '' },
      { garment_measurement_id: 5, value: null },
      { garment_measurement_id: 6 },
      { garment_measurement_id: 7, value: '   ' },
    ];
    const countFor = async () =>
      (await client.query('SELECT count(*) AS n FROM measurement WHERE customer_id = $1', [USMAN])).rows[0].n;

    const before = await countFor();
    const { rows } = await client.query(RECORD_MEASUREMENTS, [USMAN, JSON.stringify(values)]);
    assert.equal(rows[0].p_saved, 2);
    assert.equal(await countFor(), before + 2);
  });
});

test('sp_record_measurements refuses a set where every value is blank', async () => {
  const values = [
    { garment_measurement_id: 2, value: '' },
    { garment_measurement_id: 3 },
  ];
  await assert.rejects(pool.query(RECORD_MEASUREMENTS, [USMAN, JSON.stringify(values)]), {
    message: /^Enter at least one measurement/,
  });
});

test('sp_record_measurements saves nothing if one value in the set is wrong', async () => {
  const values = [
    { garment_measurement_id: 2, value: 41 },
    { garment_measurement_id: 3, value: -5 },
  ];
  // Usman's rows only (see rowCounts above).
  const countFor = async () =>
    (await pool.query('SELECT count(*) AS n FROM measurement WHERE customer_id = $1', [USMAN])).rows[0].n;

  const before = await countFor();
  await assert.rejects(pool.query(RECORD_MEASUREMENTS, [USMAN, JSON.stringify(values)]));
  assert.equal(await countFor(), before);
});
