// US-5.1: add a worker. Each test uses its own phone numbers (0300777xxxx),
// so the tests don't depend on each other. The test database is rebuilt
// before every run.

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
  const res = await fetch(app.url(`/api/workers${path}`), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const add = (body) => call('POST', '', body);
const get = (workerId) => call('GET', `/${workerId}`);

async function workersWithPhone(digits) {
  const { rows } = await pool.query('SELECT count(*) AS n FROM worker WHERE phone = $1', [digits]);
  return rows[0].n;
}

test('adds a worker, available by default, with the phone stored as 11 digits', async () => {
  const created = await add({ name: '  Faisal Khan ', phone: '0300-7770001', role: 'stitcher' });
  assert.equal(created.status, 201);
  assert.deepEqual(await get(created.body.worker_id), {
    status: 200,
    body: {
      worker_id: created.body.worker_id,
      name: 'Faisal Khan',
      phone: '03007770001',
      role: 'stitcher',
      available: true,
      garments: [],
    },
  });
});

test('a worker can be added as unavailable', async () => {
  const created = await add({ name: 'Away', phone: '03007770002', role: 'cutter', available: false });
  assert.equal((await get(created.body.worker_id)).body.available, false);
});

test('name, phone and role are all required, and the reply names every missing one', async () => {
  assert.deepEqual(await add({}), { status: 400, body: { error: 'Name, phone and role are required.' } });
  assert.deepEqual(await add({ name: 'A', phone: ' ' }), {
    status: 400,
    body: { error: 'Phone and role are required.' },
  });
  assert.deepEqual(await add({ name: 'A', phone: '03007770003' }), { status: 400, body: { error: 'Role is required.' } });
  assert.equal(await workersWithPhone('03007770003'), 0);
});

test('the role must be cutter, stitcher, embroiderer or finisher; capitals are fine', async () => {
  assert.deepEqual(await add({ name: 'A', phone: '03007770004', role: 'tailor' }), {
    status: 400,
    body: { error: 'Role must be cutter, stitcher, embroiderer or finisher.' },
  });
  for (const [role, phoneNumber] of [
    ['cutter', '03007770005'],
    ['Embroiderer', '03007770006'],
    [' FINISHER ', '03007770007'],
  ]) {
    const created = await add({ name: 'Role Test', phone: phoneNumber, role });
    assert.equal(created.status, 201, role);
    assert.equal((await get(created.body.worker_id)).body.role, role.trim().toLowerCase());
  }
});

test('the phone follows the same format rules as customer phones', async () => {
  // Letters and other signs make a phone wrong; only spaces and dashes are taken out.
  const wrong = ['1234', '04001234567', '0300-777000', '030077700089', '0300x7770001', 'Tel: 03007770001'];
  for (const bad of wrong) {
    assert.deepEqual(await add({ name: 'A', phone: bad, role: 'cutter' }), {
      status: 400,
      body: { error: 'Phone must be 11 digits starting with 03, like 0321-4567890.' },
    });
  }
});

test("a phone another worker has is refused, naming that worker", async () => {
  const { rows } = await pool.query('SELECT worker_id, name, phone FROM worker ORDER BY worker_id LIMIT 1');
  const dashed = `${rows[0].phone.slice(0, 4)}-${rows[0].phone.slice(4)}`;
  assert.deepEqual(await add({ name: 'Someone Else', phone: dashed, role: 'cutter' }), {
    status: 409,
    body: {
      error: 'A worker with this phone number already exists.',
      worker_id: rows[0].worker_id,
      worker_name: rows[0].name,
    },
  });
  assert.equal(await workersWithPhone(rows[0].phone), 1);
});

test('two saves of the same worker at the same moment create only one', async () => {
  const worker = { name: 'Twice', phone: '03007770008', role: 'cutter' };
  const replies = await Promise.all([add(worker), add(worker)]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await workersWithPhone('03007770008'), 1);
});

test('a name over 100 characters, or available that is not true or false, is refused', async () => {
  assert.equal((await add({ name: 'x'.repeat(101), phone: '03007770009', role: 'cutter' })).status, 400);
  assert.deepEqual(await add({ name: 'A', phone: '03007770009', role: 'cutter', available: 'no' }), {
    status: 400,
    body: { error: 'Available must be true or false.' },
  });
  assert.equal(await workersWithPhone('03007770009'), 0);
});

test('lists every worker by name', async () => {
  // Other test files add workers at the same time, so the list is
  // compared with the workers there before and after the request:
  // everyone there before is listed, and no one who isn't there after.
  const ids = async () => (await pool.query('SELECT worker_id FROM worker')).rows.map((r) => r.worker_id);
  const before = await ids();
  const { status, body } = await call('GET', '');
  const after = await ids();
  assert.equal(status, 200);
  const listed = body.map((w) => w.worker_id);
  assert.equal(new Set(listed).size, listed.length, 'someone is listed twice');
  assert.deepEqual(before.filter((id) => !listed.includes(id)), [], 'missing from the list');
  assert.deepEqual(listed.filter((id) => !after.includes(id)), [], 'listed but not a worker');
  const names = body.map((w) => w.name.toLowerCase());
  assert.deepEqual(names, [...names].sort());
});

test('an unknown worker answers 404, and a bad id 400', async () => {
  assert.deepEqual(await get(999999), { status: 404, body: { error: 'Worker not found.' } });
  assert.equal((await get('abc')).status, 400);
});
