// US-4.2: update a customer's measurements, keeping the old values, and
// the history of one measurement. Each test adds its own customers (phones
// 0300557xxxx), and the file adds its own garment type, so the tests don't
// depend on each other or on other test files.

import './env.js';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { startApp } from './helpers.js';

let app;
let kurta; // { garment_type_id, fields: { Length: id, Chest: id, Sleeve: id } }

before(async () => {
  app = await startApp(createApp);
  const { rows } = await pool.query(
    "INSERT INTO garment_type (type_name) VALUES ('Update Kurta') RETURNING garment_type_id",
  );
  kurta = { garment_type_id: rows[0].garment_type_id, fields: {} };
  for (const name of ['Length', 'Chest', 'Sleeve']) {
    const added = await pool.query(
      'INSERT INTO garment_measurement (garment_type_id, measurement_name) VALUES ($1, $2) RETURNING garment_measurement_id',
      [kurta.garment_type_id, name],
    );
    kurta.fields[name] = added.rows[0].garment_measurement_id;
  }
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
    [name, `0300557${String(phoneSuffix).padStart(4, '0')}`],
  );
  return rows[0].customer_id;
}

// A value recorded on an earlier day, as if measured then.
const recordedOn = (customerId, name, value, unit, date) =>
  pool.query(
    'INSERT INTO measurement (customer_id, garment_measurement_id, value, unit, date_recorded) VALUES ($1, $2, $3, $4, $5)',
    [customerId, kurta.fields[name], value, unit, date],
  );

async function call(method, path, body) {
  const res = await fetch(app.url(`/api/customers${path}`), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

// The update as the form sends it: only the values that changed.
const update = (customerId, values) =>
  call('POST', `/${customerId}/measurements`, {
    garment_type_id: kurta.garment_type_id,
    values: Object.entries(values).map(([name, [value, unit]]) => ({
      garment_measurement_id: kurta.fields[name],
      value,
      unit,
    })),
  });

const history = (customerId, name) => call('GET', `/${customerId}/measurements/${kurta.fields[name]}`);

async function today() {
  return (await pool.query("SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS d")).rows[0].d;
}

test('a changed value is saved as a new row dated today; the old rows are kept', async () => {
  const customerId = await newCustomer('Update Faisal');
  await recordedOn(customerId, 'Length', 42, 'in', '2026-11-01');
  await recordedOn(customerId, 'Chest', 40, 'in', '2026-11-01');

  const reply = await update(customerId, { Chest: [41, 'cm'] });
  assert.equal(reply.status, 201);
  assert.deepEqual(reply.body, { saved: 1 });

  const { rows } = await pool.query(
    `SELECT gm.measurement_name AS name, m.value::float AS value, m.unit, to_char(m.date_recorded, 'YYYY-MM-DD') AS date
     FROM measurement m JOIN garment_measurement gm USING (garment_measurement_id)
     WHERE m.customer_id = $1 ORDER BY m.measurement_id`,
    [customerId],
  );
  assert.deepEqual(rows, [
    { name: 'Length', value: 42, unit: 'in', date: '2026-11-01' },
    { name: 'Chest', value: 40, unit: 'in', date: '2026-11-01' },
    { name: 'Chest', value: 41, unit: 'cm', date: await today() },
  ]);
});

test('the profile shows the latest value of each, with the date it was recorded', async () => {
  const customerId = await newCustomer('Update Profile');
  await recordedOn(customerId, 'Length', 42, 'in', '2026-11-01');
  await recordedOn(customerId, 'Chest', 40, 'in', '2026-11-01');
  await update(customerId, { Chest: [41.5, 'in'] });

  const date = await today();
  const { body } = await call('GET', `/${customerId}`);
  assert.equal(body.measurements.length, 1);
  const [group] = body.measurements;
  assert.equal(group.date_recorded, date);
  assert.deepEqual(
    group.values.map((v) => [v.measurement_name, v.value, v.unit, v.date_recorded]),
    [
      ['Length', 42, 'in', '2026-11-01'],
      ['Chest', 41.5, 'in', date],
    ],
  );
});

test("one measurement's history lists every value, newest first, the first being the latest", async () => {
  const customerId = await newCustomer('Update History');
  await recordedOn(customerId, 'Chest', 39, 'in', '2026-06-15');
  await recordedOn(customerId, 'Chest', 40, 'in', '2026-11-01');
  await recordedOn(customerId, 'Length', 42, 'in', '2026-11-01'); // another measurement: not listed
  // Two updates on the same day: the later one is the latest.
  await update(customerId, { Chest: [41, 'in'] });
  await update(customerId, { Chest: [104, 'cm'] });

  const date = await today();
  const { status, body } = await history(customerId, 'Chest');
  assert.equal(status, 200);
  assert.deepEqual(
    { ...body, values: body.values.map(({ value, unit, date_recorded }) => [value, unit, date_recorded]) },
    {
      customer_id: customerId,
      customer_name: 'Update History',
      garment_measurement_id: kurta.fields.Chest,
      measurement_name: 'Chest',
      garment_type_id: kurta.garment_type_id,
      type_name: 'Update Kurta',
      values: [
        [104, 'cm', date],
        [41, 'in', date],
        [40, 'in', '2026-11-01'],
        [39, 'in', '2026-06-15'],
      ],
    },
  );
  assert.ok(body.values.every((v) => Number.isInteger(v.measurement_id)));

  // The first is the value the profile shows.
  const profile = await call('GET', `/${customerId}`);
  const chest = profile.body.measurements[0].values.find((v) => v.measurement_name === 'Chest');
  assert.deepEqual([chest.value, chest.unit], [104, 'cm']);
});

test("the history is only this customer's, and empty for a measurement never taken", async () => {
  const customerId = await newCustomer('Update Mine');
  const otherId = await newCustomer('Update Other');
  await recordedOn(otherId, 'Sleeve', 25, 'in', '2026-11-01');
  await recordedOn(customerId, 'Sleeve', 24, 'in', '2026-11-02');

  assert.deepEqual(
    (await history(customerId, 'Sleeve')).body.values.map((v) => v.value),
    [24],
  );
  const never = await history(customerId, 'Length');
  assert.equal(never.status, 200);
  assert.deepEqual(never.body.values, []);
});

test('an unknown customer or measurement answers 404, and a bad id 400', async () => {
  const customerId = await newCustomer('Update Missing');
  const noCustomer = await call('GET', `/999999/measurements/${kurta.fields.Chest}`);
  assert.equal(noCustomer.status, 404);
  assert.equal(noCustomer.body.error, 'Customer not found.');

  const noMeasurement = await call('GET', `/${customerId}/measurements/999999`);
  assert.equal(noMeasurement.status, 404);
  assert.equal(noMeasurement.body.error, 'Measurement not found.');

  assert.equal((await call('GET', `/${customerId}/measurements/abc`)).status, 400);
  assert.equal((await call('GET', `/abc/measurements/${kurta.fields.Chest}`)).status, 400);
});
