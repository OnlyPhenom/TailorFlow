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
  // Other test files add customers at the same time, so the list is
  // compared with the customers there before and after the search:
  // everyone there before is listed, and no one who isn't there after.
  const ids = async () => (await pool.query('SELECT customer_id FROM customer')).rows.map((r) => r.customer_id);
  const before = await ids();
  const { status, body } = await search('');
  const after = await ids();
  assert.equal(status, 200);
  const listed = body.flatMap((main) => [main.customer_id, ...main.family.map((f) => f.customer_id)]);
  assert.equal(new Set(listed).size, listed.length, 'someone is listed twice');
  assert.deepEqual(before.filter((id) => !listed.includes(id)), [], 'missing from the list');
  assert.deepEqual(listed.filter((id) => !after.includes(id)), [], 'listed but not a customer');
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

// ---- US-2.3: profile -------------------------------------------------------

// A new main account with nothing yet, for the tests below.
async function newCustomer(name, phoneNumber) {
  const created = await post({ name, phone: phoneNumber, address: 'x' });
  assert.equal(created.status, 201);
  return created.body.customer_id;
}

test('a new customer has no family, orders or measurements yet', async () => {
  const customerId = await newCustomer('Fresh Start', '03005550101');
  const { status, body } = await get(customerId);
  assert.equal(status, 200);
  assert.deepEqual(
    { family: body.family, orders: body.orders, measurements: body.measurements },
    { family: [], orders: [], measurements: [] },
  );
});

test('a main account lists its family members by name, each with their number of orders', async () => {
  const { body } = await get(sample.main_id);
  const { rows } = await pool.query(
    `SELECT s.customer_id, s.name, (SELECT count(*) FROM orders o WHERE o.customer_id = s.customer_id) AS order_count
     FROM customer s WHERE s.main_account_id = $1 ORDER BY s.name, s.customer_id`,
    [sample.main_id],
  );
  assert.ok(rows.length > 0);
  assert.deepEqual(body.family, rows);
});

test('a family member has no family of their own and names their main account', async () => {
  const { body } = await get(sample.sub_id);
  assert.deepEqual(body.family, []);
  assert.equal(body.main_account_id, sample.main_id);
  assert.equal(body.main_account_name, sample.main_name);
});

test('orders are newest first, each with its status, delivery date and payment', async () => {
  const customerId = await newCustomer('Order Ordering', '03005550102');
  const add = async (orderDate, deliveryDate, price) =>
    (
      await pool.query(
        `INSERT INTO orders (customer_id, order_date, delivery_date, total_price, payment_status)
         VALUES ($1, $2, $3, $4, 'advance') RETURNING order_id`,
        [customerId, orderDate, deliveryDate, price],
      )
    ).rows[0].order_id;
  const oldest = await add('2026-11-01', '2026-11-10', 1500);
  const sameDayFirst = await add('2026-11-20', '2026-11-30', 2500.5);
  const sameDaySecond = await add('2026-11-20', '2026-12-01', 3000);

  const { body } = await get(customerId);
  assert.deepEqual(body.orders.map((o) => o.order_id), [sameDaySecond, sameDayFirst, oldest]);
  assert.deepEqual(body.orders[1], {
    order_id: sameDayFirst,
    order_type: 'new',
    order_date: '2026-11-20',
    delivery_date: '2026-11-30',
    status: 'booked',
    payment_status: 'advance',
    total_price: 2500.5,
    number_of_garments: 0,
  });
});

test('measurements show only the latest value of each, grouped by garment type with the newest date', async () => {
  const customerId = await newCustomer('Measured Twice', '03005550103');
  const { rows: fields } = await pool.query(
    `SELECT gt.garment_type_id, gt.type_name, gm.garment_measurement_id, gm.measurement_name
     FROM garment_measurement gm JOIN garment_type gt ON gt.garment_type_id = gm.garment_type_id
     WHERE gt.type_name IN ('Kurta', 'Trouser') ORDER BY gm.garment_measurement_id`,
  );
  const kurta = fields.filter((f) => f.type_name === 'Kurta');
  const trouser = fields.filter((f) => f.type_name === 'Trouser');
  const record = (field, value, unit, date) =>
    pool.query(
      'INSERT INTO measurement (customer_id, garment_measurement_id, value, unit, date_recorded) VALUES ($1, $2, $3, $4, $5)',
      [customerId, field.garment_measurement_id, value, unit, date],
    );
  await record(kurta[0], 40, 'in', '2026-11-01'); // replaced below
  await record(kurta[0], 41.25, 'in', '2026-11-20');
  await record(kurta[1], 96, 'cm', '2026-11-10');
  await record(trouser[0], 38, 'in', '2026-10-05');

  const { body } = await get(customerId);
  assert.deepEqual(body.measurements, [
    {
      garment_type_id: kurta[0].garment_type_id,
      type_name: 'Kurta',
      date_recorded: '2026-11-20',
      values: [
        {
          garment_measurement_id: kurta[0].garment_measurement_id,
          measurement_name: kurta[0].measurement_name,
          value: 41.25,
          unit: 'in',
          date_recorded: '2026-11-20',
        },
        {
          garment_measurement_id: kurta[1].garment_measurement_id,
          measurement_name: kurta[1].measurement_name,
          value: 96,
          unit: 'cm',
          date_recorded: '2026-11-10',
        },
      ],
    },
    {
      garment_type_id: trouser[0].garment_type_id,
      type_name: 'Trouser',
      date_recorded: '2026-10-05',
      values: [
        {
          garment_measurement_id: trouser[0].garment_measurement_id,
          measurement_name: trouser[0].measurement_name,
          value: 38,
          unit: 'in',
          date_recorded: '2026-10-05',
        },
      ],
    },
  ]);
});

// ---- US-2.4: edit ----------------------------------------------------------

// Sends an edit. Unless the test gives its own `original`, the edit says
// the customer's details are what is stored now, as the form would.
async function put(customerId, body) {
  const full = { ...body };
  if (!('original' in full)) {
    const { rows } = await pool.query('SELECT name, phone, address FROM customer WHERE customer_id = $1', [
      Number(customerId) || 0,
    ]);
    full.original = rows[0]
      ? { name: rows[0].name, phone: rows[0].phone ?? '', address: rows[0].address ?? '' }
      : { name: '', phone: '', address: '' };
  }
  const res = await fetch(app.url(`/api/customers/${customerId}`), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(full),
  });
  return { status: res.status, body: await res.json() };
}

async function stored(customerId) {
  const { rows } = await pool.query(
    "SELECT name, phone, address, main_account_id, to_char(date_registered, 'YYYY-MM-DD') AS date_registered FROM customer WHERE customer_id = $1",
    [customerId],
  );
  return rows[0];
}

test("edits a main account's name, phone and address; the registration date and account type stay", async () => {
  const customerId = await newCustomer('Before Edit', '03005550201');
  const before = await stored(customerId);
  const reply = await put(customerId, {
    name: ' After Edit ',
    phone: '0300-5550202',
    address: 'New address',
    main_account_id: sample.main_id, // ignored: the account type can't change here
  });
  assert.deepEqual(reply, { status: 200, body: { customer_id: customerId } });
  assert.deepEqual(await stored(customerId), {
    name: 'After Edit',
    phone: '03005550202',
    address: 'New address',
    main_account_id: null,
    date_registered: before.date_registered,
  });
});

test('a customer can keep their own phone', async () => {
  const customerId = await newCustomer('Same Phone', '03005550203');
  assert.equal((await put(customerId, { name: 'Same Phone', phone: '0300-5550203', address: 'Moved' })).status, 200);
  assert.equal((await stored(customerId)).address, 'Moved');
});

test('the same checks as registering, and nothing is saved when they fail', async () => {
  const customerId = await newCustomer('Checked', '03005550204');
  const before = await stored(customerId);
  assert.deepEqual(await put(customerId, { name: ' ', phone: '', address: 'x' }), {
    status: 400,
    body: { error: 'Name and phone are required.' },
  });
  assert.deepEqual(await put(customerId, { name: 'A', phone: '1234', address: 'x' }), {
    status: 400,
    body: { error: 'Phone must be 11 digits starting with 03, like 0321-4567890.' },
  });
  assert.deepEqual(await stored(customerId), before);
});

test("a phone another customer has is refused, naming that customer", async () => {
  const customerId = await newCustomer('Would Clash', '03005550205');
  const before = await stored(customerId);
  const { status, body } = await put(customerId, { name: 'Would Clash', phone: sample.phone, address: 'x' });
  assert.equal(status, 409);
  assert.deepEqual(body, {
    error: 'A customer with this phone number already exists.',
    customer_id: sample.main_id,
    customer_name: sample.main_name,
  });
  assert.deepEqual(await stored(customerId), before);
});

test("a family member's name can be edited, but not a phone or address of their own", async () => {
  const created = await post({ main_account_id: sample.main_id, name: 'Old Name' });
  const memberId = created.body.customer_id;
  assert.deepEqual(await put(memberId, { name: 'New Name' }), { status: 200, body: { customer_id: memberId } });
  const { name, phone: ownPhone, address, main_account_id: mainId } = await stored(memberId);
  assert.deepEqual({ name, ownPhone, address, mainId }, { name: 'New Name', ownPhone: null, address: null, mainId: sample.main_id });
  assert.deepEqual(await put(memberId, { name: 'X', phone: '03005550206' }), {
    status: 400,
    body: { error: "A family member uses the main account's phone and address, so leave them out." },
  });
  assert.deepEqual(await put(memberId, { name: '' }), { status: 400, body: { error: 'Name is required.' } });
  assert.equal((await stored(memberId)).name, 'New Name');
});

test("the customer's orders, measurements and family stay linked after an edit", async () => {
  const counts = async () =>
    (
      await pool.query(
        `SELECT (SELECT count(*) FROM orders WHERE customer_id = $1) AS orders,
                (SELECT count(*) FROM measurement WHERE customer_id = $1) AS measurements,
                (SELECT count(*) FROM customer WHERE main_account_id = $1) AS family`,
        [sample.main_id],
      )
    ).rows[0];
  const before = await counts();
  const profileBefore = (await get(sample.main_id)).body;
  assert.ok(before.orders > 0 && before.measurements > 0 && before.family > 0);

  const reply = await put(sample.main_id, { name: 'Renamed Main', phone: '03005550207', address: 'Elsewhere' });
  assert.equal(reply.status, 200);

  assert.deepEqual(await counts(), before);
  const profileAfter = (await get(sample.main_id)).body;
  assert.deepEqual(profileAfter.orders, profileBefore.orders);
  assert.deepEqual(profileAfter.measurements, profileBefore.measurements);
  assert.deepEqual(profileAfter.family, profileBefore.family);
  // Family members now show the new phone and the new name.
  const member = (await get(sample.sub_id)).body;
  assert.equal(member.phone, '03005550207');
  assert.equal(member.main_account_name, 'Renamed Main');

  // Put it back, so the sample stays as other tests expect.
  await put(sample.main_id, { name: sample.main_name, phone: sample.phone, address: sample.address });
});

test('editing an unknown customer answers 404, and a bad id 400', async () => {
  assert.deepEqual(await put(999999, { name: 'X', phone: '03005550208', address: 'x' }), {
    status: 404,
    body: { error: 'Customer not found.' },
  });
  assert.equal((await put('abc', { name: 'X' })).status, 400);
});

// ---- US-2.4: two edits at the same time ----------------------------------

const CHANGED_MESSAGE =
  'Someone else changed this customer while you were editing. Load the latest details and make your change again.';

test('an edit made from details that are no longer current is refused, and the other edit is kept', async () => {
  const customerId = await newCustomer('Two Tabs', '03005550301');
  const opened = { name: 'Two Tabs', phone: '03005550301', address: 'x' }; // both tabs open the form

  const first = await put(customerId, { name: 'Two Tabs', phone: '03005550301', address: 'New address', original: opened });
  assert.equal(first.status, 200);
  const second = await put(customerId, { name: 'Renamed', phone: '03005550301', address: 'x', original: opened });
  assert.deepEqual(second, { status: 409, body: { error: CHANGED_MESSAGE, changed: true } });

  const { name, address } = await stored(customerId);
  assert.deepEqual({ name, address }, { name: 'Two Tabs', address: 'New address' });

  // With the latest details loaded, the second edit goes through.
  const retry = await put(customerId, { name: 'Renamed', phone: '03005550301', address: 'New address' });
  assert.equal(retry.status, 200);
  assert.equal((await stored(customerId)).name, 'Renamed');
});

test('two edits sent at the same moment from the same details: one is saved, the other refused', async () => {
  const customerId = await newCustomer('Same Moment', '03005550302');
  const opened = { name: 'Same Moment', phone: '03005550302', address: 'x' };
  const replies = await Promise.all([
    put(customerId, { name: 'From Tab A', phone: '03005550302', address: 'x', original: opened }),
    put(customerId, { name: 'Same Moment', phone: '03005550302', address: 'From Tab B', original: opened }),
  ]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
  const { name, address } = await stored(customerId);
  assert.ok(
    (name === 'From Tab A' && address === 'x') || (name === 'Same Moment' && address === 'From Tab B'),
    `both edits were mixed: ${name}, ${address}`,
  );
});

test("a family member's edit is refused too if their name changed meanwhile", async () => {
  const memberId = (await post({ main_account_id: sample.main_id, name: 'Family Two Tabs' })).body.customer_id;
  assert.equal((await put(memberId, { name: 'Changed First', original: { name: 'Family Two Tabs' } })).status, 200);
  assert.deepEqual(await put(memberId, { name: 'Changed Second', original: { name: 'Family Two Tabs' } }), {
    status: 409,
    body: { error: CHANGED_MESSAGE, changed: true },
  });
  assert.equal((await stored(memberId)).name, 'Changed First');
});

test('an edit without the details it started from is refused', async () => {
  const customerId = await newCustomer('No Original', '03005550303');
  for (const original of [undefined, null, 'x', ['a'], { name: 'No Original', phone: '03005550303' }]) {
    assert.deepEqual(await put(customerId, { name: 'Y', phone: '03005550303', address: 'x', original }), {
      status: 400,
      body: { error: 'The edit must include the details as they were when the form was opened.' },
    });
  }
  assert.equal((await stored(customerId)).name, 'No Original');
});

test('a name, phone or address that is not text, and an id that is not a whole number, are refused', async () => {
  assert.deepEqual(await post({ name: 123, phone: '03005550090', address: 'x' }), {
    status: 400,
    body: { error: 'Name must be text.' },
  });
  assert.equal((await post({ name: { first: 'A' }, phone: '03005550090', address: 'x' })).status, 400);
  assert.deepEqual(await post({ name: 'A', phone: '03005550090', address: ['x'] }), {
    status: 400,
    body: { error: 'Address must be text.' },
  });
  for (const mainAccountId of [true, [sample.main_id], '1e0', '0x1']) {
    assert.deepEqual(await post({ main_account_id: mainAccountId, name: 'X' }), {
      status: 400,
      body: { error: 'Main account id must be a positive whole number.' },
    });
  }
  assert.equal((await get('1e0')).status, 400);
  assert.equal((await get('0x1')).status, 400);

  // An id as digits in text still works, as it does in the address bar.
  assert.equal((await post({ main_account_id: String(sample.main_id), name: 'Id As Text' })).status, 201);
});
