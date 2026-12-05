// Turns any error into a JSON reply: { "error": "message for the user" }.
//
// Business-rule errors raised by our triggers and procedures (RAISE
// EXCEPTION, SQLSTATE P0001) already have plain-language messages, so they
// are passed straight through. Constraint errors get a friendly message
// looked up by the constraint's name.

import { HttpError } from './validate.js';

const CONSTRAINT_MESSAGES = {
  uq_customer_phone: 'A customer with this phone number already exists.',
  uq_worker_phone: 'A worker with this phone number already exists.',
  uq_garment_type_name: 'A garment type with this name already exists.',
  uq_gm_type_name: 'This garment type already has a measurement with that name.',
  uq_co_type_cat_name: 'That option already exists in this category.',
  pk_garment_customization: 'That option is already chosen for this garment.',
  chk_customer_phone: 'Phone must be 11 digits starting with 03.',
  chk_worker_phone: 'Phone must be 11 digits starting with 03.',
  chk_customer_name: 'Name is required.',
  chk_customer_addr: 'Address is required.',
  chk_customer_account:
    "A customer needs a phone and an address. A family member added to a main account has neither; they use the main account's.",
  chk_customer_not_own_main: "A customer can't be their own main account.",
  chk_worker_role: 'Role must be cutter, stitcher, embroiderer or finisher.',
  chk_orders_dates: 'The delivery date must be on or after the order date.',
  chk_orders_price: "The price can't be negative.",
  chk_orders_alteration: 'An alteration must name its original order, and a new order must not.',
  chk_orders_status: 'That is not a valid order status.',
  chk_orders_payment: 'Payment must be unpaid, advance or paid.',
  chk_garment_status: 'That is not a valid garment status.',
  chk_measurement_value: 'Measurements must be greater than zero.',
  chk_measurement_unit: 'Units must be in or cm.',
};

// Tables that can block a delete because rows still point at them.
const IN_USE_BY = {
  measurement: 'recorded measurements',
  garment: 'garments',
  garment_customization: 'garments',
  orders: 'orders',
  fabric: 'fabrics',
};

// Error codes that mean the API can't use the database at all: it isn't
// running or can't be reached, the login in server/.env is wrong, the
// database doesn't exist, or it's starting up or shutting down.
const DATABASE_DOWN = [
  'ECONNREFUSED', 'ENOTFOUND', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH',
  '28P01', '28000', '3D000', '57P01', '57P03', '08001', '08006',
];

export function isDatabaseDown(err) {
  const code = err.code ?? err.errors?.[0]?.code;
  if (DATABASE_DOWN.includes(code)) return true;
  // The pool's own connection timeout has no code, only a message.
  return /timeout exceeded when trying to connect|connection timeout|Connection terminated/i.test(
    err.message ?? '',
  );
}

export function notFoundRoute(req, res) {
  res.status(404).json({ error: `There is no API route for ${req.method} ${req.originalUrl}.` });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ ...err.details, error: err.message });
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request body is not valid JSON.' });
  }

  const code = err.code ?? err.errors?.[0]?.code;

  switch (code) {
    case 'P0001': // RAISE EXCEPTION from a trigger or procedure
      return res.status(409).json({ error: err.message });

    case '23505': // unique_violation
      return res.status(409).json({
        error: CONSTRAINT_MESSAGES[err.constraint] ?? 'That value is already in use.',
      });

    case '23514': // check_violation
      return res.status(400).json({
        error: CONSTRAINT_MESSAGES[err.constraint] ?? `A value breaks the rule "${err.constraint}".`,
      });

    case '23502': // not_null_violation
      return res.status(400).json({ error: `${err.column ?? 'A required value'} is required.` });

    case '23503': // foreign_key_violation
      if (/still referenced/.test(err.detail ?? '')) {
        const table = (err.detail.match(/from table "(\w+)"/) ?? [])[1];
        return res.status(409).json({
          error: `This is still used by ${IN_USE_BY[table] ?? 'other records'}, so it can't be deleted.`,
        });
      }
      return res.status(400).json({
        error: 'Something in the request refers to a record that does not exist. Check the ids.',
      });

    case '22P02': // invalid_text_representation
    case '22003': // numeric_value_out_of_range
    case '22007': // invalid_datetime_format
    case '22008': // datetime_field_overflow
    case '22001': // string_data_right_truncation
      return res.status(400).json({ error: 'A value in the request has the wrong format or is too long.' });

    default:
      if (isDatabaseDown(err)) {
        console.error('Database connection failed:', err.message);
        return res.status(503).json({
          error: "Can't reach the database. Check server/.env and that PostgreSQL is running.",
        });
      }
      console.error(err);
      return res.status(500).json({ error: 'Something went wrong on the server.' });
  }
}
