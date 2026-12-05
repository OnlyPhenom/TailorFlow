// Customers.
//
//   GET  /api/customers?q=   search by phone or name (empty: everyone)
//   POST /api/customers      register a main account, or a family member
//                            (sub account) of an existing main account
//   GET  /api/customers/:id  one customer's profile
//   PUT  /api/customers/:id  edit a customer's name, phone and address
//
// A main account has its own phone (unique) and address. A family member
// has only a name and uses the main account's phone and address
// (decision D11). The database enforces the same rules with
// chk_customer_account, uq_customer_phone and trg_customer_rules.

import { Router } from 'express';

import { query } from '../db.js';
import { badRequest, HttpError, id, notFound, optionalId, phone, text } from '../validate.js';

const router = Router();

const DUPLICATE_PHONE = 'A customer with this phone number already exists.';

// Names every missing field at once: "Phone and address are required."
function requireAll(fields) {
  const missing = Object.entries(fields)
    .filter(([, value]) => !String(value ?? '').trim())
    .map(([label]) => label);
  if (missing.length === 0) return;
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}`;
  const sentence = list.charAt(0).toUpperCase() + list.slice(1);
  throw badRequest(`${sentence} ${missing.length === 1 ? 'is' : 'are'} required.`);
}

// The customer who already has this phone, if any. When editing, the
// customer being edited doesn't count (keeping your own phone is fine).
async function phoneOwner(digits, exceptId = 0) {
  const { rows } = await query('SELECT customer_id, name FROM customer WHERE phone = $1 AND customer_id <> $2', [
    digits,
    exceptId,
  ]);
  return rows[0];
}

const FAMILY_FIELDS = "A family member uses the main account's phone and address, so leave them out.";

// 409 with the existing customer, so the app can link to them and offer
// to add a family member there instead.
function duplicatePhone(owner) {
  return new HttpError(409, DUPLICATE_PHONE, { customer_id: owner.customer_id, customer_name: owner.name });
}

router.post('/', async (req, res) => {
  const body = req.body ?? {};
  const mainAccountId = optionalId(body.main_account_id, 'Main account id');
  if (!mainAccountId) requireAll({ name: body.name, phone: body.phone, address: body.address });
  const name = text(body.name, 'Name', { max: 100 });

  // A family member: only the name; phone and address come from the main account.
  if (mainAccountId) {
    if (text(body.phone, 'Phone', { required: false }) || text(body.address, 'Address', { required: false })) {
      throw badRequest(FAMILY_FIELDS);
    }
    const main = await query('SELECT customer_id FROM customer WHERE customer_id = $1', [mainAccountId]);
    if (main.rowCount === 0) throw notFound('Main account');

    // trg_customer_rules refuses a family member of a family member (409).
    const { rows } = await query(
      'INSERT INTO customer (main_account_id, name) VALUES ($1, $2) RETURNING customer_id',
      [mainAccountId, name],
    );
    return res.status(201).json(rows[0]);
  }

  const digits = phone(text(body.phone, 'Phone'));
  const address = text(body.address, 'Address', { max: 255 });

  const owner = await phoneOwner(digits);
  if (owner) throw duplicatePhone(owner);

  try {
    const { rows } = await query(
      'INSERT INTO customer (name, phone, address) VALUES ($1, $2, $3) RETURNING customer_id',
      [name, digits, address],
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    // Someone else saved the same phone between the check and the insert.
    if (error.constraint === 'uq_customer_phone') {
      const winner = await phoneOwner(digits);
      if (winner) throw duplicatePhone(winner);
    }
    throw error;
  }
});

// Search. One box for both: text made only of digits, spaces and dashes
// searches phone numbers; anything else searches names. Both match part of
// the value, and names ignore capitals. An empty search lists everyone.
//
// Phone searches (and the empty search) list main accounts, each with its
// family members under it, since the family shares the phone (decision D11).
// Name searches list every matching person; a family member shows the
// main account's phone and name.
router.get('/', async (req, res) => {
  const search = text(req.query.q, 'Search', { required: false, max: 100 }) ?? '';
  const isPhoneSearch = search === '' || (/^[\d\s-]+$/.test(search) && /\d/.test(search));

  if (isPhoneSearch) {
    const digits = search.replace(/\D/g, '');
    const { rows } = await query(
      `SELECT c.customer_id, c.name, c.phone, NULL::int AS main_account_id, NULL AS main_account_name,
              (SELECT count(*) FROM orders o WHERE o.customer_id = c.customer_id) AS order_count,
              COALESCE((SELECT json_agg(json_build_object(
                                 'customer_id', s.customer_id, 'name', s.name,
                                 'order_count', (SELECT count(*) FROM orders o WHERE o.customer_id = s.customer_id))
                               ORDER BY s.name, s.customer_id)
                        FROM customer s WHERE s.main_account_id = c.customer_id), '[]') AS family
       FROM   customer c
       WHERE  c.main_account_id IS NULL
       AND    c.phone LIKE '%' || $1 || '%'
       ORDER  BY c.name, c.customer_id`,
      [digits],
    );
    return res.json(rows);
  }

  // % and _ typed by the tailor are searched for as themselves.
  const pattern = search.replace(/[\\%_]/g, '\\$&');
  const { rows } = await query(
    `SELECT c.customer_id, c.name, COALESCE(c.phone, m.phone) AS phone,
            c.main_account_id, m.name AS main_account_name, (SELECT count(*) FROM orders o WHERE o.customer_id = c.customer_id) AS order_count
     FROM   customer c
     LEFT   JOIN customer m ON m.customer_id = c.main_account_id
     WHERE  c.name ILIKE '%' || $1 || '%'
     ORDER  BY c.name, c.customer_id`,
    [pattern],
  );
  res.json(rows.map((row) => ({ ...row, family: [] })));
});

// The customer profile: details, family, orders and latest measurements.
// A family member shows the main account's phone and address, and has
// orders and measurements of their own.
router.get('/:id', async (req, res) => {
  const customerId = id(req.params.id, 'Customer id');
  const { rows } = await query(
    `SELECT c.customer_id, c.name, c.main_account_id, m.name AS main_account_name,
            COALESCE(c.phone, m.phone) AS phone, COALESCE(c.address, m.address) AS address,
            c.date_registered
     FROM   customer c
     LEFT   JOIN customer m ON m.customer_id = c.main_account_id
     WHERE  c.customer_id = $1`,
    [customerId],
  );
  if (rows.length === 0) throw notFound('Customer');

  // Family members (only a main account has them).
  const family = await query(
    `SELECT s.customer_id, s.name,
            (SELECT count(*) FROM orders o WHERE o.customer_id = s.customer_id) AS order_count
     FROM   customer s
     WHERE  s.main_account_id = $1
     ORDER  BY s.name, s.customer_id`,
    [customerId],
  );

  // Orders, newest first.
  const orders = await query(
    `SELECT order_id, order_type, order_date, delivery_date, status, payment_status,
            total_price, number_of_garments
     FROM   orders
     WHERE  customer_id = $1
     ORDER  BY order_date DESC, order_id DESC`,
    [customerId],
  );

  // The latest value of each measurement, grouped by garment type. Each
  // group's date is the date of its newest value.
  const measurements = await query(
    `SELECT garment_type_id, type_name, max(date_recorded) AS date_recorded,
            json_agg(json_build_object(
                       'garment_measurement_id', garment_measurement_id,
                       'measurement_name', measurement_name,
                       'value', value, 'unit', unit, 'date_recorded', date_recorded)
                     ORDER BY garment_measurement_id) AS values
     FROM   vw_latest_measurements
     WHERE  customer_id = $1
     GROUP  BY garment_type_id, type_name
     ORDER  BY type_name, garment_type_id`,
    [customerId],
  );

  res.json({ ...rows[0], family: family.rows, orders: orders.rows, measurements: measurements.rows });
});

// The details as they were when the form was opened. The edit is saved
// only if the customer still has them, so two edits made at the same time
// (two tabs, two phones) can't silently undo each other.
function original(body, fields) {
  const value = body.original;
  const ok =
    value && typeof value === 'object' && !Array.isArray(value) && fields.every((f) => typeof value[f] === 'string');
  if (!ok) throw badRequest('The edit must include the details as they were when the form was opened.');
  return value;
}

const changed = () =>
  new HttpError(
    409,
    'Someone else changed this customer while you were editing. Load the latest details and make your change again.',
    { changed: true },
  );

// Edit. The same checks as registering: a main account needs a name, a
// valid phone no one else has, and an address; a family member has only a
// name. The customer id never changes, so their orders, measurements and
// family stay linked. Whether someone is a main account or a family
// member can't be changed here.
router.put('/:id', async (req, res) => {
  const customerId = id(req.params.id, 'Customer id');
  const body = req.body ?? {};
  const found = await query('SELECT main_account_id FROM customer WHERE customer_id = $1', [customerId]);
  if (found.rowCount === 0) throw notFound('Customer');

  if (found.rows[0].main_account_id) {
    requireAll({ name: body.name });
    const name = text(body.name, 'Name', { max: 100 });
    if (text(body.phone, 'Phone', { required: false }) || text(body.address, 'Address', { required: false })) {
      throw badRequest(FAMILY_FIELDS);
    }
    const was = original(body, ['name']);
    const { rowCount } = await query('UPDATE customer SET name = $1 WHERE customer_id = $2 AND name = $3', [
      name,
      customerId,
      was.name,
    ]);
    if (rowCount === 0) throw changed();
    return res.json({ customer_id: customerId });
  }

  requireAll({ name: body.name, phone: body.phone, address: body.address });
  const name = text(body.name, 'Name', { max: 100 });
  const digits = phone(text(body.phone, 'Phone'));
  const address = text(body.address, 'Address', { max: 255 });
  const was = original(body, ['name', 'phone', 'address']);

  const owner = await phoneOwner(digits, customerId);
  if (owner) throw duplicatePhone(owner);

  try {
    const { rowCount } = await query(
      `UPDATE customer SET name = $1, phone = $2, address = $3
       WHERE  customer_id = $4 AND name = $5 AND phone = $6 AND address = $7`,
      [name, digits, address, customerId, was.name, was.phone, was.address],
    );
    if (rowCount === 0) throw changed();
  } catch (error) {
    // Someone else saved the same phone between the check and the update.
    if (error.constraint === 'uq_customer_phone') {
      const winner = await phoneOwner(digits, customerId);
      if (winner) throw duplicatePhone(winner);
    }
    throw error;
  }
  res.json({ customer_id: customerId });
});

export default router;
