// US-3.1: add a garment type with its measurements and design options.
// Each test uses its own type names, so the tests don't depend on each
// other. The test database is rebuilt before every run.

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
  const res = await fetch(app.url(`/api/garment-types${path}`), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const add = (body) => call('POST', '', body);
const get = (garmentTypeId) => call('GET', `/${garmentTypeId}`);

// How many rows of each kind are stored for types with this name.
async function storedCounts(typeName) {
  const { rows } = await pool.query(
    `SELECT (SELECT count(*) FROM garment_type WHERE lower(type_name) = lower($1)) AS types,
            (SELECT count(*) FROM garment_measurement gm JOIN garment_type gt USING (garment_type_id)
             WHERE lower(gt.type_name) = lower($1)) AS measurements,
            (SELECT count(*) FROM customization_option co JOIN garment_type gt USING (garment_type_id)
             WHERE lower(gt.type_name) = lower($1)) AS options`,
    [typeName],
  );
  return rows[0];
}

test('adds a garment type with its measurements and its options grouped by category', async () => {
  const created = await add({
    type_name: ' Angrakha ',
    measurements: ['Length', ' Chest ', 'Sleeve'],
    categories: [
      { category: 'Collar', options: ['Band', 'Round'] },
      { category: 'Cuff', options: ['Plain'] },
    ],
  });
  assert.equal(created.status, 201);

  const { status, body } = await get(created.body.garment_type_id);
  assert.equal(status, 200);
  assert.equal(body.type_name, 'Angrakha');
  assert.deepEqual(
    body.measurements.map((m) => m.measurement_name),
    ['Length', 'Chest', 'Sleeve'],
  );
  assert.deepEqual(
    body.categories.map((c) => [c.category, c.options.map((o) => o.option_name)]),
    [
      ['Collar', ['Band', 'Round']],
      ['Cuff', ['Plain']],
    ],
  );
});

test('options are optional; at least one measurement is not', async () => {
  const created = await add({ type_name: 'Lungi', measurements: ['Length'] });
  assert.equal(created.status, 201);
  assert.deepEqual((await get(created.body.garment_type_id)).body.categories, []);

  assert.deepEqual(await add({ type_name: 'No Fields', measurements: [] }), {
    status: 400,
    body: { error: 'Add at least one measurement.' },
  });
  assert.deepEqual(await add({ type_name: 'No Fields' }), {
    status: 400,
    body: { error: 'Add at least one measurement.' },
  });
  assert.deepEqual(await storedCounts('No Fields'), { types: 0, measurements: 0, options: 0 });
});

test('the name is required', async () => {
  assert.deepEqual(await add({ type_name: '  ', measurements: ['Length'] }), {
    status: 400,
    body: { error: 'Name is required.' },
  });
});

test('the name must be unique, regardless of capitals', async () => {
  const { rows } = await pool.query("SELECT garment_type_id FROM garment_type WHERE type_name = 'Kurta'");
  const before = await storedCounts('kurta');
  for (const name of ['Kurta', 'KURTA', ' kurta ']) {
    assert.deepEqual(await add({ type_name: name, measurements: ['Length'] }), {
      status: 409,
      body: {
        error: 'There is already a garment type called Kurta.',
        garment_type_id: rows[0].garment_type_id,
        type_name: 'Kurta',
      },
    });
  }
  assert.deepEqual(await storedCounts('kurta'), before);
  assert.equal(before.types, 1);
});

test('two saves of the same new type at the same moment create only one', async () => {
  const type = { type_name: 'Achkan', measurements: ['Length'] };
  const replies = await Promise.all([add(type), add({ ...type, type_name: 'ACHKAN' })]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [201, 409]);
  assert.deepEqual(await storedCounts('Achkan'), { types: 1, measurements: 1, options: 0 });
});

test('measurement names must be unique within the type, regardless of capitals', async () => {
  assert.deepEqual(await add({ type_name: 'Repeat Fields', measurements: ['Length', 'Chest', 'length '] }), {
    status: 400,
    body: { error: 'The measurement "length" is listed twice.' },
  });
  assert.deepEqual(await storedCounts('Repeat Fields'), { types: 0, measurements: 0, options: 0 });
});

test('the same measurement name can be used by different types', async () => {
  const created = await add({ type_name: 'Kameez Only', measurements: ['Length', 'Chest'] });
  assert.equal(created.status, 201);
});

test('options must be unique within their category, but may repeat across categories', async () => {
  assert.deepEqual(
    await add({
      type_name: 'Repeat Options',
      measurements: ['Length'],
      categories: [{ category: 'Collar', options: ['Band', 'BAND'] }],
    }),
    { status: 400, body: { error: 'The option "BAND" is listed twice in Collar.' } },
  );
  assert.deepEqual(
    await add({
      type_name: 'Repeat Options',
      measurements: ['Length'],
      categories: [
        { category: 'Collar', options: ['Band'] },
        { category: 'collar', options: ['Round'] },
      ],
    }),
    { status: 400, body: { error: 'The category "collar" is listed twice.' } },
  );
  assert.deepEqual(await storedCounts('Repeat Options'), { types: 0, measurements: 0, options: 0 });

  const created = await add({
    type_name: 'Shared Option',
    measurements: ['Length'],
    categories: [
      { category: 'Collar', options: ['Plain'] },
      { category: 'Cuff', options: ['Plain'] },
    ],
  });
  assert.equal(created.status, 201);
});

test('a category needs a name and at least one option', async () => {
  assert.deepEqual(
    await add({ type_name: 'Empty Category', measurements: ['Length'], categories: [{ category: 'Pocket', options: [] }] }),
    { status: 400, body: { error: 'Add at least one option to Pocket, or remove it.' } },
  );
  assert.deepEqual(
    await add({ type_name: 'Empty Category', measurements: ['Length'], categories: [{ category: ' ', options: ['Side'] }] }),
    { status: 400, body: { error: 'Each category name is required.' } },
  );
});

test('a blank or too long name anywhere is refused, and nothing is saved', async () => {
  const long = 'x'.repeat(51);
  const cases = [
    [{ type_name: long, measurements: ['Length'] }, 'Name must be at most 50 characters.'],
    [{ type_name: 'Too Long', measurements: ['Length', ' '] }, 'Each measurement name is required.'],
    [{ type_name: 'Too Long', measurements: [long] }, 'Each measurement name must be at most 50 characters.'],
    [
      { type_name: 'Too Long', measurements: ['Length'], categories: [{ category: 'Collar', options: ['Band', long] }] },
      'Each option name in Collar must be at most 50 characters.',
    ],
  ];
  for (const [body, error] of cases) {
    assert.deepEqual(await add(body), { status: 400, body: { error } });
  }
  assert.deepEqual(await storedCounts('Too Long'), { types: 0, measurements: 0, options: 0 });
});

test('if the database refuses any part, nothing of the type is saved', async () => {
  // A NUL character passes the checks above but PostgreSQL can't store it,
  // so the last option fails after the type and its measurements were inserted.
  const reply = await add({
    type_name: 'Half Saved',
    measurements: ['Length', 'Chest'],
    categories: [{ category: 'Collar', options: ['Band', 'Bad\u0000Option'] }],
  });
  assert.equal(reply.status >= 400, true);
  assert.deepEqual(await storedCounts('Half Saved'), { types: 0, measurements: 0, options: 0 });
});

test('lists every type by name, with its number of measurements and options', async () => {
  // Other test files add and edit types at the same time, so the list is
  // compared with the types as they were before and after the request:
  // every type that didn't change in between is listed exactly as stored,
  // nothing is listed that isn't there after, and the list is in name order.
  const stored = async () =>
    (
      await pool.query(
        `SELECT gt.garment_type_id, gt.type_name,
                (SELECT count(*) FROM garment_measurement gm WHERE gm.garment_type_id = gt.garment_type_id) AS measurement_count,
                (SELECT count(*) FROM customization_option co WHERE co.garment_type_id = gt.garment_type_id) AS option_count
         FROM garment_type gt`,
      )
    ).rows;
  const before = await stored();
  const { status, body } = await call('GET', '');
  const after = await stored();
  assert.equal(status, 200);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const unchanged = before.filter((type) => after.some((later) => same(type, later)));
  assert.ok(unchanged.length >= 5, 'the sample types are there');
  assert.deepEqual(unchanged.filter((type) => !body.some((listed) => same(listed, type))), [], 'missing or wrong');
  const afterIds = after.map((t) => t.garment_type_id);
  assert.deepEqual(body.filter((t) => !afterIds.includes(t.garment_type_id)), [], 'listed but not a type');
  assert.deepEqual(
    body,
    [...body].sort(
      (a, b) => a.type_name.toLowerCase().localeCompare(b.type_name.toLowerCase()) || a.garment_type_id - b.garment_type_id,
    ),
  );
  assert.ok(body.some((t) => t.type_name === 'Kurta' && t.measurement_count === 5));
});

test('an unknown garment type answers 404, and a bad id 400', async () => {
  assert.deepEqual(await get(999999), { status: 404, body: { error: 'Garment type not found.' } });
  assert.equal((await get('abc')).status, 400);
});
