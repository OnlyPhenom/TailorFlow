// US-0.3, criterion 4: errors raised by triggers and constraints come back
// as readable messages (400 or 409), not as raw database errors.
// Each statement runs in a transaction that is rolled back, so nothing changes.

import './env.js';

import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { pool, withTransaction } from '../src/db.js';
import { errorHandler, isDatabaseDown } from '../src/errors.js';
import { badRequest } from '../src/validate.js';
import { fakeResponse } from './helpers.js';

after(async () => {
  await pool.end();
});

// Runs SQL that the database must refuse, and returns the error it raised.
async function refusedBy(sql) {
  try {
    await withTransaction((client) => client.query(sql));
  } catch (error) {
    return error;
  }
  throw new Error(`The database accepted: ${sql}`);
}

function reply(error) {
  const res = fakeResponse();
  const quiet = console.error;
  console.error = () => {};
  try {
    errorHandler(error, {}, res, () => {});
  } finally {
    console.error = quiet;
  }
  return res;
}

test('a business rule broken in a trigger answers 409 with the trigger message', async () => {
  const error = await refusedBy("UPDATE orders SET status = 'cancelled' WHERE order_id = 4");
  const res = reply(error);
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.error, "Order 4 can't be cancelled because cutting has already started.");
});

test('a broken check constraint answers 400 with a plain message', async () => {
  const error = await refusedBy('UPDATE orders SET delivery_date = order_date - 1 WHERE order_id = 5');
  const res = reply(error);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error, 'The delivery date must be on or after the order date.');
});

test('a duplicate value answers 409 with a plain message', async () => {
  const error = await refusedBy(
    "INSERT INTO customer (name, phone, address) VALUES ('Test', '03001122334', 'Test address')",
  );
  const res = reply(error);
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.error, 'A customer with this phone number is already registered.');
});

test('a family member given their own phone answers 400 with a plain message', async () => {
  const error = await refusedBy(
    "INSERT INTO customer (main_account_id, name, phone) VALUES (1, 'Test', '03009998887')",
  );
  const res = reply(error);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /^A customer needs a phone and an address\./);
});

test('a garment type name that differs only in capitals answers 409', async () => {
  const error = await refusedBy("INSERT INTO garment_type (type_name) VALUES ('KURTA')");
  const res = reply(error);
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.error, 'A garment type with this name already exists.');
});

test('raw database wording never reaches the reply', async () => {
  const error = await refusedBy("INSERT INTO customer (name, phone, address) VALUES ('Test', '123', 'x')");
  const res = reply(error);
  assert.equal(res.statusCode, 400);
  assert.doesNotMatch(res.body.error, /violates|constraint|relation/);
});

test('an input check from validate.js keeps its own status and message', () => {
  const res = reply(badRequest('Name is required.'));
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error, 'Name is required.');
});

test('an unexpected error answers 500 without showing its details', () => {
  const res = reply(new Error('secret internal detail'));
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.error, 'Something went wrong on the server.');
});

test('connection problems are recognised as "database down"', () => {
  assert.equal(isDatabaseDown({ code: 'ECONNREFUSED' }), true);
  assert.equal(isDatabaseDown({ errors: [{ code: 'ECONNREFUSED' }] }), true);
  assert.equal(isDatabaseDown({ code: '28P01' }), true); // wrong password
  assert.equal(isDatabaseDown({ message: 'timeout exceeded when trying to connect' }), true);
  assert.equal(isDatabaseDown({ code: 'P0001', message: 'rule broken' }), false);
});
