// Customers.
//
//   GET  /api/customers?q=   search by phone or name (empty: everyone)
//   POST /api/customers      register a main account, or a family member
//                            (sub account) of an existing main account
//   GET  /api/customers/:id  one customer's profile
//   PUT  /api/customers/:id  edit a customer's name, phone and address
//   POST /api/customers/:id/measurements
//                            record a customer's measurements for one
//                            garment type (US-4.1); updating them is the
//                            same call with the changed values (US-4.2)
//   GET  /api/customers/:id/measurements/:measurementId
//                            every value recorded for one of the
//                            customer's measurements, newest first (US-4.2)
//
// A main account has its own phone (unique) and address. A family member
// has only a name and uses the main account's phone and address
// (decision D11). The database enforces the same rules with
// chk_customer_account, uq_customer_phone and trg_customer_rules.

import { Router } from 'express';

import { query } from '../db.js';
import { badRequest, HttpError, id, list, notFound, optionalId, phone, requireAll, text, UNITS } from '../validate.js';

const router = Router();

const DUPLICATE_PHONE = 'A customer with this phone number already exists.';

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

// ---- US-4.1: record measurements -------------------------------------------

// A value left empty on the form is skipped, not saved.
const isBlank = (value) => value === undefined || value === null || (typeof value === 'string' && !value.trim());

// A measurement's value: a number, or its digits as text ("38.5"), above 0
// and below 1000 with at most 2 decimals (the column is NUMERIC(5,2)).
// Messages name the measurement, so the form can show them as they are.
function measurementValue(value, name) {
  const numeric =
    (typeof value === 'number' && Number.isFinite(value)) ||
    (typeof value === 'string' && /^(\d+\.?\d*|\.\d+)$/.test(value.trim()));
  if (!numeric) {
    // "-2" is a number, just not one a measurement can be.
    if (typeof value === 'string' && /^-(\d+\.?\d*|\.\d+)$/.test(value.trim())) {
      throw badRequest(`${name} must be greater than 0.`);
    }
    throw badRequest(`${name} must be a number, like 38.5.`);
  }
  const number = Number(typeof value === 'string' ? value.trim() : value);
  if (number <= 0) throw badRequest(`${name} must be greater than 0.`);
  if (number >= 1000) throw badRequest(`${name} must be less than 1000.`);
  if (Math.round(number * 100) / 100 !== number) throw badRequest(`${name} can have at most 2 decimal places.`);
  return number;
}

// Left out or empty means inches (the shop's usual unit).
function measurementUnit(value, name) {
  if (isBlank(value)) return 'in';
  const unit = typeof value === 'string' ? value.trim().toLowerCase() : value;
  if (!UNITS.includes(unit)) throw badRequest(`The unit for ${name} must be in or cm.`);
  return unit;
}

// Record a set of measurements for one garment type, all in one call to
// sp_record_measurements (decision D13). Body:
//   { "garment_type_id": 2,
//     "values": [{ "garment_measurement_id": 6, "value": 41.5, "unit": "in" }, ...] }
// Only that type's measurements can be sent, each once, in any order.
// Empty values are skipped; at least one is needed. Each value is saved as
// a new row dated today, so earlier ones stay as history and the profile
// (vw_latest_measurements) shows the new ones straight away. Family
// members have measurements of their own.
router.post('/:id/measurements', async (req, res) => {
  const customerId = id(req.params.id, 'Customer id');
  const body = req.body ?? {};
  const found = await query('SELECT 1 FROM customer WHERE customer_id = $1', [customerId]);
  if (found.rowCount === 0) throw notFound('Customer');

  const typeId = id(body.garment_type_id, 'Garment type id');
  const type = await query(
    `SELECT gt.type_name, gm.garment_measurement_id, gm.measurement_name
     FROM   garment_type gt
     LEFT   JOIN garment_measurement gm ON gm.garment_type_id = gt.garment_type_id
     WHERE  gt.garment_type_id = $1`,
    [typeId],
  );
  if (type.rowCount === 0) throw notFound('Garment type');
  const typeName = type.rows[0].type_name;
  const names = new Map(type.rows.map((row) => [row.garment_measurement_id, row.measurement_name]));

  const seen = new Set();
  const values = [];
  for (const item of list(body.values, 'Values')) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw badRequest('Each value must name its measurement.');
    }
    const measurementId = id(item.garment_measurement_id, 'Measurement id');
    const name = names.get(measurementId);
    if (!name) throw badRequest(`Measurement ${measurementId} is not one of the ${typeName} measurements.`);
    if (seen.has(measurementId)) throw badRequest(`${name} is listed twice.`);
    seen.add(measurementId);
    if (isBlank(item.value)) continue;
    values.push({
      garment_measurement_id: measurementId,
      value: measurementValue(item.value, name),
      unit: measurementUnit(item.unit, name),
    });
  }
  if (values.length === 0) throw badRequest('Enter at least one measurement before saving.');

  try {
    const { rows } = await query('CALL sp_record_measurements($1, $2::jsonb, NULL)', [
      customerId,
      JSON.stringify(values),
    ]);
    res.status(201).json({ saved: rows[0].p_saved });
  } catch (error) {
    // A measurement was removed from the type (US-3.2) after the check above.
    if (error.constraint === 'fk_measurement_gm') {
      throw new HttpError(
        409,
        `The ${typeName} measurements were changed while you were filling the form. Load the form again.`,
      );
    }
    throw error;
  }
});

// ---- US-4.2: the history of one measurement ---------------------------------

// Every value recorded for one measurement (say Kurta chest), newest first,
// so the first is the one the profile shows. Updating a measurement adds a
// row and keeps the old ones (decision D4), so nothing here is ever lost.
router.get('/:id/measurements/:measurementId', async (req, res) => {
  const customerId = id(req.params.id, 'Customer id');
  const measurementId = id(req.params.measurementId, 'Measurement id');
  const customer = await query('SELECT name FROM customer WHERE customer_id = $1', [customerId]);
  if (customer.rowCount === 0) throw notFound('Customer');
  const measurement = await query(
    `SELECT gm.measurement_name, gt.garment_type_id, gt.type_name
     FROM   garment_measurement gm
     JOIN   garment_type gt ON gt.garment_type_id = gm.garment_type_id
     WHERE  gm.garment_measurement_id = $1`,
    [measurementId],
  );
  if (measurement.rowCount === 0) throw notFound('Measurement');

  const values = await query(
    `SELECT measurement_id, value, unit, date_recorded
     FROM   measurement
     WHERE  customer_id = $1 AND garment_measurement_id = $2
     ORDER  BY date_recorded DESC, measurement_id DESC`,
    [customerId, measurementId],
  );
  res.json({
    customer_id: customerId,
    customer_name: customer.rows[0].name,
    garment_measurement_id: measurementId,
    ...measurement.rows[0],
    values: values.rows,
  });
});

export default router;
