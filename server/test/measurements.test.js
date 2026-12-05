// US-4.1: record a customer's measurements for one garment type. Each test
// adds its own customers (phones 0300556xxxx), and the file adds its own
// two garment types, so the tests don't depend on each other or on other
// test files.

import './env.js';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { startApp } from './helpers.js';

let app;
let kurta; // { garment_type_id, fields: { Length: id, Chest: id, ... } }
let trouser;

async function addType(typeName, names) {
  const { rows } = await pool.query('INSERT INTO garment_type (type_name) VALUES ($1) RETURNING garment_type_id', [
    typeName,
  ]);
  const typeId = rows[0].garment_type_id;
  const fields = {};
  for (const name of names) {
    const added = await pool.query(
      'INSERT INTO garment_measurement (garment_type_id, measurement_name) VALUES ($1, $2) RETURNING garment_measurement_id',
      [typeId, name],
    );
    fields[name] = added.rows[0].garment_measurement_id;
  }
  return { garment_type_id: typeId, type_name: typeName, fields };
}

before(async () => {
  app = await startApp(createApp);
  kurta = await addType('Measure Kurta', ['Length', 'Chest', 'Shoulder', 'Sleeve', 'Collar']);
  trouser = await addType('Measure Trouser', ['Length', 'Waist']);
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
    [name, `0300556${String(phoneSuffix).padStart(4, '0')}`],
  );
  return rows[0].customer_id;
}

async function record(customerId, body) {
  const res = await fetch(app.url(`/api/customers/${customerId}/measurements`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

async function profile(customerId) {
  const res = await fetch(app.url(`/api/customers/${customerId}`));
  return res.json();
}

// Every measurement row saved for a customer, oldest first.
async function saved(customerId) {
  const { rows } = await pool.query(
    `SELECT garment_measurement_id, value::float AS value, unit, to_char(date_recorded, 'YYYY-MM-DD') AS date
     FROM measurement WHERE customer_id = $1 ORDER BY measurement_id`,
    [customerId],
  );
  return rows;
}

async function today() {
  return (await pool.query("SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS d")).rows[0].d;
}

const value = (name, v, unit) => ({ garment_measurement_id: kurta.fields[name], value: v, unit });

test("records one garment type's measurements in any order, each with its own unit; blank ones are skipped", async () => {
  const customerId = await newCustomer('Measure Bilal');
  const reply = await record(customerId, {
    garment_type_id: kurta.garment_type_id,
    values: [
      value('Collar', '15.5', 'in'),
      value('Chest', 104, 'cm'),
      value('Length', '  ', 'in'), // blank: skipped
      { garment_measurement_id: kurta.fields.Sleeve, value: 24.25 }, // no unit: inches
      value('Shoulder', null, 'cm'), // blank: skipped
    ],
  });
  assert.equal(reply.status, 201);
  assert.deepEqual(reply.body, { saved: 3 });

  const date = await today();
  assert.deepEqual(await saved(customerId), [
    { garment_measurement_id: kurta.fields.Collar, value: 15.5, unit: 'in', date },
    { garment_measurement_id: kurta.fields.Chest, value: 104, unit: 'cm', date },
    { garment_measurement_id: kurta.fields.Sleeve, value: 24.25, unit: 'in', date },
  ]);
});

test('the profile shows the new values straight away, and earlier ones stay as history', async () => {
  const customerId = await newCustomer('Measure Danish');
  await pool.query(
    "INSERT INTO measurement (customer_id, garment_measurement_id, value, unit, date_recorded) VALUES ($1, $2, 40, 'in', '2026-01-10')",
    [customerId, kurta.fields.Chest],
  );

  const reply = await record(customerId, {
    garment_type_id: kurta.garment_type_id,
    values: [value('Chest', 41.5, 'in'), value('Length', 42, 'in')],
  });
  assert.equal(reply.status, 201);

  const date = await today();
  const { measurements } = await profile(customerId);
  assert.deepEqual(measurements, [
    {
      garment_type_id: kurta.garment_type_id,
      type_name: 'Measure Kurta',
      date_recorded: date,
      values: [
        { garment_measurement_id: kurta.fields.Length, measurement_name: 'Length', value: 42, unit: 'in', date_recorded: date },
        { garment_measurement_id: kurta.fields.Chest, measurement_name: 'Chest', value: 41.5, unit: 'in', date_recorded: date },
      ],
    },
  ]);
  // The older chest value is still there.
  assert.equal((await saved(customerId)).length, 3);
});

test('the set is saved in one CALL to sp_record_measurements (decision D13)', async () => {
  const customerId = await newCustomer('Measure Proof');
  // Logs the statement and transaction each row for this customer was
  // inserted by. Other test files add measurements at the same time, so
  // only this customer's rows are logged.
  await pool.query('CREATE TABLE IF NOT EXISTS test_measurement_log (customer_id INT, statement TEXT, xact BIGINT)');
  await pool.query(`
    CREATE OR REPLACE FUNCTION test_log_measurement() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.customer_id = ${customerId} THEN
        INSERT INTO test_measurement_log VALUES (NEW.customer_id, current_query(), txid_current());
      END IF;
      RETURN NEW;
    END $$`);
  await pool.query(
    'CREATE TRIGGER test_log_measurement AFTER INSERT ON measurement FOR EACH ROW EXECUTE FUNCTION test_log_measurement()',
  );
  try {
    const reply = await record(customerId, {
      garment_type_id: kurta.garment_type_id,
      values: [value('Length', 40), value('Chest', 38), value('Collar', 15)],
    });
    assert.equal(reply.status, 201);
  } finally {
    await pool.query('DROP TRIGGER test_log_measurement ON measurement');
    await pool.query('DROP FUNCTION test_log_measurement()');
  }
  const { rows } = await pool.query('SELECT statement, xact FROM test_measurement_log WHERE customer_id = $1', [
    customerId,
  ]);
  await pool.query('DROP TABLE test_measurement_log');

  assert.equal(rows.length, 3);
  assert.equal(new Set(rows.map((r) => r.statement)).size, 1);
  assert.equal(new Set(rows.map((r) => r.xact)).size, 1);
  assert.match(rows[0].statement, /^CALL sp_record_measurements\(/);
});

test('values must be numbers greater than 0; nothing in the set is saved if one is wrong', async () => {
  const customerId = await newCustomer('Measure Checks');
  const cases = [
    [0, 'Chest must be greater than 0.'],
    ['0.00', 'Chest must be greater than 0.'],
    [-2, 'Chest must be greater than 0.'],
    ['-2', 'Chest must be greater than 0.'],
    ['abc', 'Chest must be a number, like 38.5.'],
    ['38in', 'Chest must be a number, like 38.5.'],
    ['1e2', 'Chest must be a number, like 38.5.'],
    [true, 'Chest must be a number, like 38.5.'],
    [[38], 'Chest must be a number, like 38.5.'],
    [1000, 'Chest must be less than 1000.'],
    ['41.256', 'Chest can have at most 2 decimal places.'],
  ];
  for (const [wrong, message] of cases) {
    const refused = await record(customerId, {
      garment_type_id: kurta.garment_type_id,
      values: [value('Length', 40), value('Chest', wrong)],
    });
    assert.equal(refused.status, 400, `${JSON.stringify(wrong)}: ${refused.body.error}`);
    assert.equal(refused.body.error, message);
  }
  for (const unit of ['mm', 'IN ', 5]) {
    const reply = await record(customerId, {
      garment_type_id: kurta.garment_type_id,
      values: [value('Length', 40), value('Chest', 38, unit)],
    });
    if (unit === 'IN ') {
      // Capitals and spaces are fine; it is saved as 'in'. Removed again
      // below, so the count stays at zero for the check after the loop.
      assert.equal(reply.status, 201);
      await pool.query('DELETE FROM measurement WHERE customer_id = $1', [customerId]);
      continue;
    }
    assert.equal(reply.status, 400);
    assert.equal(reply.body.error, 'The unit for Chest must be in or cm.');
  }
  assert.deepEqual(await saved(customerId), []);

  // 999.99 is the largest the column holds.
  const largest = await record(customerId, { garment_type_id: kurta.garment_type_id, values: [value('Length', 999.99)] });
  assert.equal(largest.status, 201);
});

test('a set with every value blank is refused, and nothing is saved', async () => {
  const customerId = await newCustomer('Measure Blank');
  for (const values of [[], [value('Length', ''), value('Chest', null), { garment_measurement_id: kurta.fields.Collar }]]) {
    const refused = await record(customerId, { garment_type_id: kurta.garment_type_id, values });
    assert.equal(refused.status, 400);
    assert.equal(refused.body.error, 'Enter at least one measurement before saving.');
  }
  const noList = await record(customerId, { garment_type_id: kurta.garment_type_id });
  assert.equal(noList.status, 400);
  assert.equal(noList.body.error, 'Values must be a list.');
  assert.deepEqual(await saved(customerId), []);
});

test("only the chosen type's measurements can be sent, each once", async () => {
  const customerId = await newCustomer('Measure Fields');
  const cases = [
    [
      [value('Length', 40), { garment_measurement_id: trouser.fields.Waist, value: 32 }],
      `Measurement ${trouser.fields.Waist} is not one of the Measure Kurta measurements.`,
    ],
    // Even an empty value must belong to the type.
    [
      [value('Length', 40), { garment_measurement_id: trouser.fields.Waist, value: '' }],
      `Measurement ${trouser.fields.Waist} is not one of the Measure Kurta measurements.`,
    ],
    [[value('Chest', 40), value('Chest', 41)], 'Chest is listed twice.'],
    [[value('Chest', 40), value('Chest', '')], 'Chest is listed twice.'],
    [[value('Chest', 40), 'Length: 40'], 'Each value must name its measurement.'],
    [[{ value: 40 }], 'Measurement id must be a positive whole number.'],
  ];
  for (const [values, message] of cases) {
    const refused = await record(customerId, { garment_type_id: kurta.garment_type_id, values });
    assert.equal(refused.status, 400, message);
    assert.equal(refused.body.error, message);
  }
  assert.deepEqual(await saved(customerId), []);
});

test('an unknown customer or garment type answers 404, and a bad id 400', async () => {
  const customerId = await newCustomer('Measure Missing');
  const body = { garment_type_id: kurta.garment_type_id, values: [value('Length', 40)] };

  const noCustomer = await record(999999, body);
  assert.equal(noCustomer.status, 404);
  assert.equal(noCustomer.body.error, 'Customer not found.');
  assert.equal((await record('abc', body)).status, 400);

  const noType = await record(customerId, { ...body, garment_type_id: 999999 });
  assert.equal(noType.status, 404);
  assert.equal(noType.body.error, 'Garment type not found.');

  const missingType = await record(customerId, { values: body.values });
  assert.equal(missingType.status, 400);
  assert.equal(missingType.body.error, 'Garment type id must be a positive whole number.');
  assert.deepEqual(await saved(customerId), []);
});

test('a family member has measurements of their own', async () => {
  const mainId = await newCustomer('Measure Father');
  const { rows } = await pool.query(
    "INSERT INTO customer (main_account_id, name) VALUES ($1, 'Measure Son') RETURNING customer_id",
    [mainId],
  );
  const sonId = rows[0].customer_id;

  const reply = await record(sonId, { garment_type_id: trouser.garment_type_id, values: [{ garment_measurement_id: trouser.fields.Waist, value: 28 }] });
  assert.equal(reply.status, 201);
  assert.deepEqual(
    (await profile(sonId)).measurements.map((group) => group.type_name),
    ['Measure Trouser'],
  );
  assert.deepEqual((await profile(mainId)).measurements, []);
});
