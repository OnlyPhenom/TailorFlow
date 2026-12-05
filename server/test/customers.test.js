// US-2.1: register a customer, as a main account or as a family member of
// one (decision D11). Each test uses its own phone numbers (0300555xxxx),
// so the tests don't depend on each other. The test database is rebuilt
// before every run.

import './env.js';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { startApp } from './helpers.js';

let app;
let sample; // a main account and a family member from the sample data
before(async () => {
  app = await startApp(createApp);
  const { rows } = await pool.query(
    `SELECT m.customer_id AS main_id, m.name AS main_name, m.phone, m.address, s.customer_id AS sub_id
     FROM   customer s JOIN customer m ON m.customer_id = s.main_account_id
     ORDER  BY s.customer_id LIMIT 1`,
  );
  sample = rows[0];
});
after(async () => {
  await app.close();
  await pool.end();
});

async function post(body) {
  const res = await fetch(app.url('/api/customers'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

async function get(id) {
  const res = await fetch(app.url(`/api/customers/${id}`));
  return { status: res.status, body: await res.json() };
}

async function today() {
  return (await pool.query("SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS d")).rows[0].d;
}

test('registers a main account; the phone is stored as 11 digits and the date is set automatically', async () => {
  const created = await post({ name: '  Hamza Tariq ', phone: '0300-5550001', address: 'House 1, Gulberg' });
  assert.equal(created.status, 201);

  const { status, body } = await get(created.body.customer_id);
  assert.equal(status, 200);
  assert.equal(body.name, 'Hamza Tariq');
  assert.equal(body.phone, '03005550001');
  assert.equal(body.address, 'House 1, Gulberg');
  assert.equal(body.main_account_id, null);
  assert.equal(body.date_registered, await today());
});

test('the phone can also be typed without the dash', async () => {
  const created = await post({ name: 'Ali Raza', phone: '03005550002', address: 'Street 2' });
  assert.equal(created.status, 201);
  assert.equal((await get(created.body.customer_id)).body.phone, '03005550002');
});

test('a registration date sent by the app is ignored', async () => {
  const created = await post({ name: 'Old Date', phone: '03005550003', address: 'x', date_registered: '2000-01-01' });
  assert.equal((await get(created.body.customer_id)).body.date_registered, await today());
});

test('the reply names every missing field', async () => {
  assert.deepEqual(await post({}), { status: 400, body: { error: 'Name, phone and address are required.' } });
  assert.deepEqual(await post({ name: 'A', phone: ' ' }), {
    status: 400,
    body: { error: 'Phone and address are required.' },
  });
  assert.deepEqual(await post({ name: 'A', phone: '03005550004' }), {
    status: 400,
    body: { error: 'Address is required.' },
  });
});

test('a phone in the wrong format is refused', async () => {
  const { status, body } = await post({ name: 'A', phone: '1234', address: 'x' });
  assert.equal(status, 400);
  assert.equal(body.error, 'Phone must be 11 digits starting with 03, like 0321-4567890.');
});

test('a duplicate phone is refused, naming the customer who has it', async () => {
  const dashed = `${sample.phone.slice(0, 4)}-${sample.phone.slice(4)}`;
  const { status, body } = await post({ name: 'Someone Else', phone: dashed, address: 'x' });
  assert.equal(status, 409);
  assert.deepEqual(body, {
    error: 'A customer with this phone number already exists.',
    customer_id: sample.main_id,
    customer_name: sample.main_name,
  });
});

test('saving the same customer twice at the same moment creates only one', async () => {
  const customer = { name: 'Twice', phone: '03005550005', address: 'x' };
  const replies = await Promise.all([post(customer), post(customer)]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [201, 409]);
  const { rows } = await pool.query('SELECT count(*) AS n FROM customer WHERE phone = $1', ['03005550005']);
  assert.equal(rows[0].n, 1);
});

test("a family member needs only a name and uses the main account's phone and address", async () => {
  const created = await post({ main_account_id: sample.main_id, name: 'Little Ahmed' });
  assert.equal(created.status, 201);

  const { body } = await get(created.body.customer_id);
  assert.equal(body.name, 'Little Ahmed');
  assert.equal(body.main_account_id, sample.main_id);
  assert.equal(body.main_account_name, sample.main_name);
  assert.equal(body.phone, sample.phone);
  assert.equal(body.address, sample.address);
  assert.equal(body.date_registered, await today());

  // Stored without a phone or address of its own.
  const stored = await pool.query('SELECT phone, address FROM customer WHERE customer_id = $1', [
    created.body.customer_id,
  ]);
  assert.deepEqual(stored.rows[0], { phone: null, address: null });
});

test('a family member still needs a name', async () => {
  assert.deepEqual(await post({ main_account_id: sample.main_id, name: ' ' }), {
    status: 400,
    body: { error: 'Name is required.' },
  });
});

test('a family member with their own phone or address is refused', async () => {
  const { status, body } = await post({ main_account_id: sample.main_id, name: 'X', phone: '03005550006' });
  assert.equal(status, 400);
  assert.equal(body.error, "A family member uses the main account's phone and address, so leave them out.");
});

test('a family member of a family member is refused by the database rule', async () => {
  const { status, body } = await post({ main_account_id: sample.sub_id, name: 'X' });
  assert.equal(status, 409);
  assert.match(body.error, /is a family member, not a main account/);
});

test('a family member of an unknown customer is refused', async () => {
  assert.deepEqual(await post({ main_account_id: 999999, name: 'X' }), {
    status: 404,
    body: { error: 'Main account not found.' },
  });
});

test('an unknown customer answers 404, and a bad id 400', async () => {
  assert.deepEqual(await get(999999), { status: 404, body: { error: 'Customer not found.' } });
  assert.equal((await get('abc')).status, 400);
});

// ---- US-2.2: search -------------------------------------------------------

async function search(q) {
  const res = await fetch(app.url(`/api/customers?q=${encodeURIComponent(q)}`));
  return { status: res.status, body: await res.json() };
}

async function orderCount(customerId) {
  const { rows } = await pool.query('SELECT count(*) AS n FROM orders WHERE customer_id = $1', [customerId]);
  return rows[0].n;
}

test('an empty search lists every customer: main accounts, with their family members under them', async () => {
  const { status, body } = await search('');
  assert.equal(status, 200);
  const listed = body.flatMap((main) => [main.customer_id, ...main.family.map((f) => f.customer_id)]).sort((a, b) => a - b);
  const { rows } = await pool.query('SELECT customer_id FROM customer ORDER BY customer_id');
  assert.deepEqual(listed, rows.map((r) => r.customer_id));
  assert.ok(body.every((main) => main.main_account_id === null && /^03\d{9}$/.test(main.phone)));
});

test('digits search phone numbers by any part, with or without the dash', async () => {
  const last4 = sample.phone.slice(-4);
  for (const q of [last4, `${sample.phone.slice(0, 4)}-${sample.phone.slice(4, 7)}`, ` ${sample.phone} `]) {
    const { body } = await search(q);
    assert.ok(body.length > 0, `no result for "${q}"`);
    assert.ok(body.every((c) => c.phone.includes(q.replace(/\D/g, ''))), `wrong result for "${q}"`);
    assert.ok(body.some((c) => c.customer_id === sample.main_id), `main account missing for "${q}"`);
  }
});

test('a phone search shows the main account with its family members and everyone\'s order count', async () => {
  const { body } = await search(sample.phone);
  assert.equal(body.length, 1);
  const [main] = body;
  assert.equal(main.name, sample.main_name);
  assert.equal(main.order_count, await orderCount(sample.main_id));

  const { rows } = await pool.query('SELECT customer_id, name FROM customer WHERE main_account_id = $1 ORDER BY name, customer_id', [
    sample.main_id,
  ]);
  assert.deepEqual(main.family.map((f) => f.customer_id), rows.map((r) => r.customer_id));
  for (const member of main.family) assert.equal(member.order_count, await orderCount(member.customer_id));
});

test('letters search names by any part, ignoring capitals', async () => {
  const part = sample.main_name.split(' ')[0].slice(1, 4).toUpperCase();
  const { body } = await search(part);
  assert.ok(body.some((c) => c.customer_id === sample.main_id));
  assert.ok(body.every((c) => c.name.toLowerCase().includes(part.toLowerCase())));
});

test("a family member found by name shows the main account's phone and name", async () => {
  const { rows } = await pool.query('SELECT name FROM customer WHERE customer_id = $1', [sample.sub_id]);
  const { body } = await search(rows[0].name);
  const member = body.find((c) => c.customer_id === sample.sub_id);
  assert.equal(member.phone, sample.phone);
  assert.equal(member.main_account_id, sample.main_id);
  assert.equal(member.main_account_name, sample.main_name);
  assert.deepEqual(member.family, []);
});

test('no match gives an empty list', async () => {
  assert.deepEqual(await search('Nobody By This Name'), { status: 200, body: [] });
  assert.deepEqual(await search('0399'), { status: 200, body: [] });
});

test('% and _ are searched for as themselves, not as wildcards', async () => {
  assert.deepEqual((await search('%')).body, []);
  assert.deepEqual((await search('_')).body, []);
});

test('a search longer than 100 characters is refused', async () => {
  assert.equal((await search('a'.repeat(101))).status, 400);
});
