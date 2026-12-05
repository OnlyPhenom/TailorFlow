// US-3.2: edit a garment type. Each test adds its own type (and its own
// customer when it needs recorded measurements or an order), so the tests
// don't depend on each other or on the sample data. The test database is
// rebuilt before every run.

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
  const res = await fetch(app.url(`/api${path}`), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const get = async (typeId) => (await call('GET', `/garment-types/${typeId}`)).body;

async function create(typeName, measurements, categories = []) {
  const created = await call('POST', '/garment-types', { type_name: typeName, measurements, categories });
  assert.equal(created.status, 201);
  return get(created.body.garment_type_id);
}

// An edit as the form sends it: the loaded type, changed by `change`, with
// the loaded type as `original`.
function editOf(loaded, change = () => {}) {
  const draft = {
    type_name: loaded.type_name,
    measurements: loaded.measurements.map(({ garment_measurement_id, measurement_name }) => ({
      garment_measurement_id,
      measurement_name,
    })),
    categories: loaded.categories.map((c) => ({
      category: c.category,
      options: c.options.map(({ option_id, option_name }) => ({ option_id, option_name })),
    })),
  };
  change(draft);
  return { ...draft, original: loaded };
}

const edit = (loaded, change) => call('PUT', `/garment-types/${loaded.garment_type_id}`, editOf(loaded, change));

// The type as names only, to compare before and after.
const names = (type) => [
  type.type_name,
  type.measurements.map((m) => m.measurement_name),
  type.categories.map((c) => [c.category, c.options.map((o) => o.option_name)]),
];

// A new main-account customer for tests that record measurements or orders.
let phoneSuffix = 0;
async function newCustomer() {
  phoneSuffix += 1;
  const { rows } = await pool.query(
    "INSERT INTO customer (name, phone, address) VALUES ('Edit Test', $1, 'Test address') RETURNING customer_id",
    [`0300888${String(phoneSuffix).padStart(4, '0')}`],
  );
  return rows[0].customer_id;
}

const inAWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

test('renames the type, a measurement, a category and an option, adds and removes, keeping ids', async () => {
  const type = await create('Edit Doublet', ['Length', 'Chest', 'Hip'], [{ category: 'Collar', options: ['Band', 'Shirt'] }]);
  const [length, chest] = type.measurements;
  const [band] = type.categories[0].options;

  const saved = await edit(type, (d) => {
    d.type_name = 'Edit Waistcoat';
    d.measurements[1].measurement_name = 'Chest round';
    d.measurements.splice(2, 1); // Hip
    d.measurements.push({ measurement_name: 'Waist' });
    d.categories[0].category = 'Neck';
    d.categories[0].options[0].option_name = 'Band neck';
    d.categories[0].options.splice(1, 1); // Shirt
    d.categories.push({ category: 'Pocket', options: [{ option_name: 'Hidden' }] });
  });
  assert.deepEqual(saved, { status: 200, body: { garment_type_id: type.garment_type_id } });

  const after = await get(type.garment_type_id);
  assert.deepEqual(names(after), [
    'Edit Waistcoat',
    ['Length', 'Chest round', 'Waist'],
    [
      ['Neck', ['Band neck']],
      ['Pocket', ['Hidden']],
    ],
  ]);
  assert.equal(after.measurements[0].garment_measurement_id, length.garment_measurement_id);
  assert.equal(after.measurements[1].garment_measurement_id, chest.garment_measurement_id);
  assert.equal(after.categories[0].options[0].option_id, band.option_id);
});

test('two names can be swapped, and a name can change only its capitals', async () => {
  const type = await create('Edit Swap', ['Chest', 'Waist'], [{ category: 'Collar', options: ['Band', 'Shirt'] }]);
  const saved = await edit(type, (d) => {
    d.type_name = 'EDIT SWAP';
    d.measurements[0].measurement_name = 'Waist';
    d.measurements[1].measurement_name = 'Chest';
    d.categories[0].options[0].option_name = 'Shirt';
    d.categories[0].options[1].option_name = 'band';
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(names(await get(type.garment_type_id)), ['EDIT SWAP', ['Waist', 'Chest'], [['Collar', ['Shirt', 'band']]]]);
});

test('a measurement in use can be renamed but not removed, with a message saying why', async () => {
  const type = await create('Edit Achkan', ['Length', 'Chest']);
  const [length, chest] = type.measurements;
  const customer = await newCustomer();
  await pool.query('CALL sp_record_measurements($1, $2, NULL)', [
    customer,
    JSON.stringify([{ garment_measurement_id: chest.garment_measurement_id, value: 40 }]),
  ]);
  const loaded = await get(type.garment_type_id);
  assert.deepEqual(
    loaded.measurements.map((m) => m.uses),
    [0, 1],
  );

  const refused = await edit(loaded, (d) => d.measurements.splice(1, 1));
  assert.equal(refused.status, 409);
  assert.equal(
    refused.body.error,
    'This can\'t be saved: the measurement "Chest" is used in 1 recorded measurement. Something in use can\'t be removed, but it can be renamed.',
  );
  assert.deepEqual(refused.body.in_use, [{ kind: 'measurement', id: chest.garment_measurement_id, name: 'Chest', uses: 1 }]);
  assert.deepEqual(names(await get(type.garment_type_id)), names(loaded));

  // The unused one can go, and the customer's record shows the new name.
  const saved = await edit(loaded, (d) => {
    d.type_name = 'Edit Achkan Long';
    d.measurements.splice(0, 1);
    d.measurements[0].measurement_name = 'Chest round';
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(names(await get(type.garment_type_id)), ['Edit Achkan Long', ['Chest round'], []]);
  const profile = (await call('GET', `/customers/${customer}`)).body;
  const group = profile.measurements.find((g) => g.garment_type_id === type.garment_type_id);
  assert.equal(group.type_name, 'Edit Achkan Long');
  assert.deepEqual(
    group.values.map((v) => v.measurement_name),
    ['Chest round'],
  );
  assert.equal(length.uses, 0);
});

test('an option a garment uses can be renamed but not removed, and the order shows the new names', async () => {
  const type = await create('Edit Jubba', ['Length'], [{ category: 'Collar', options: ['Band', 'Shirt'] }]);
  const [band, shirt] = type.categories[0].options;
  const customer = await newCustomer();
  const order = await pool.query('CALL sp_create_order($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL)', [
    customer,
    'new',
    null,
    null,
    inAWeek,
    3000,
    'unpaid',
    JSON.stringify([{ fabric_type: 'Lawn', color: 'White' }]),
    JSON.stringify([{ garment_type_id: type.garment_type_id, fabric_index: 0, option_ids: [band.option_id] }]),
  ]);
  const orderId = order.rows[0].p_order_id;
  const loaded = await get(type.garment_type_id);

  const refused = await edit(loaded, (d) => d.categories.splice(0, 1));
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /the option "Band" \(Collar\) is used by 1 garment\./);
  assert.deepEqual(
    refused.body.in_use.map((u) => u.id),
    [band.option_id],
  );

  const saved = await edit(loaded, (d) => {
    d.type_name = 'Edit Jubba Long';
    d.categories[0].category = 'Neck';
    d.categories[0].options[0].option_name = 'Band neck';
    d.categories[0].options.splice(1, 1); // Shirt, unused
  });
  assert.equal(saved.status, 200);
  const { rows } = await pool.query('SELECT type_name, options FROM vw_garment_details WHERE order_id = $1', [orderId]);
  assert.deepEqual(rows, [{ type_name: 'Edit Jubba Long', options: 'Neck: Band neck' }]);
  assert.equal(shirt.uses, 0);
});

test('the last measurement can\'t be removed, and a measurement can\'t be blank', async () => {
  const type = await create('Edit Single', ['Length']);
  assert.deepEqual(await edit(type, (d) => (d.measurements = [])), {
    status: 400,
    body: { error: 'Add at least one measurement.' },
  });
  assert.equal((await edit(type, (d) => (d.measurements[0].measurement_name = ' '))).status, 400);
  assert.deepEqual(names(await get(type.garment_type_id)), names(type));
});

test('names stay unique: another type\'s name, or a repeat within the type, is refused', async () => {
  const other = await create('Edit Taken', ['Length']);
  const type = await create('Edit Free', ['Length', 'Chest'], [{ category: 'Collar', options: ['Band'] }]);

  const taken = await edit(type, (d) => (d.type_name = 'edit taken'));
  assert.deepEqual(taken, {
    status: 409,
    body: {
      error: 'There is already a garment type called Edit Taken.',
      garment_type_id: other.garment_type_id,
      type_name: 'Edit Taken',
    },
  });
  assert.equal((await edit(type, (d) => (d.measurements[1].measurement_name = 'LENGTH'))).status, 400);
  assert.equal((await edit(type, (d) => d.categories.push({ category: 'collar', options: [{ option_name: 'X' }] }))).status, 400);
  assert.deepEqual(names(await get(type.garment_type_id)), names(type));
});

test('a change made by someone else since the form was opened is not overwritten', async () => {
  const type = await create('Edit Stale', ['Length', 'Chest']);
  assert.equal((await edit(type, (d) => (d.measurements[0].measurement_name = 'Full length'))).status, 200);

  // The second edit started from the type as it was before the first.
  const stale = await edit(type, (d) => (d.type_name = 'Edit Stale Renamed'));
  assert.equal(stale.status, 409);
  assert.equal(stale.body.changed, true);
  assert.deepEqual(names(await get(type.garment_type_id)), ['Edit Stale', ['Full length', 'Chest'], []]);
});

test('two edits of the same type at the same moment: one is saved, the other is told to reload', async () => {
  const type = await create('Edit Race', ['Length']);
  const replies = await Promise.all([
    edit(type, (d) => (d.measurements[0].measurement_name = 'First')),
    edit(type, (d) => (d.measurements[0].measurement_name = 'Second')),
  ]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
  const winner = replies[0].status === 200 ? 'First' : 'Second';
  assert.deepEqual(names(await get(type.garment_type_id))[1], [winner]);
});

test('ids from another type, or an option moved to another category, are refused', async () => {
  const other = await create('Edit Other', ['Length'], [{ category: 'Cuff', options: ['Plain'] }]);
  const type = await create('Edit Mine', ['Length'], [
    { category: 'Collar', options: ['Band', 'Shirt'] },
    { category: 'Cuff', options: ['Plain'] },
  ]);

  const foreign = await edit(type, (d) => (d.measurements[0].garment_measurement_id = other.measurements[0].garment_measurement_id));
  assert.equal(foreign.status, 400);
  const foreignOption = await edit(type, (d) => (d.categories[1].options[0].option_id = other.categories[0].options[0].option_id));
  assert.equal(foreignOption.status, 400);
  const moved = await edit(type, (d) => d.categories[1].options.push(d.categories[0].options.pop()));
  assert.deepEqual(moved, {
    status: 400,
    body: { error: '"Shirt" can\'t move to another category. Remove it and add it there instead.' },
  });
  const twice = await edit(type, (d) => d.measurements.push({ ...d.measurements[0], measurement_name: 'Again' }));
  assert.equal(twice.status, 400);
  assert.deepEqual(names(await get(type.garment_type_id)), names(type));
});

test('an unknown type answers 404, and an edit without the original is refused', async () => {
  const type = await create('Edit Missing', ['Length']);
  const body = editOf(type);
  assert.deepEqual(await call('PUT', '/garment-types/999999', body), {
    status: 404,
    body: { error: 'Garment type not found.' },
  });
  delete body.original;
  assert.deepEqual(await call('PUT', `/garment-types/${type.garment_type_id}`, body), {
    status: 400,
    body: { error: 'The edit must include the garment type as it was when the form was opened.' },
  });
});
