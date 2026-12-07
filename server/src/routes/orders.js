// Orders.
//
//   GET  /api/orders       find orders by status, payment and due date, and
//                          by order number, phone or name (US-6.3)
//   GET  /api/orders/upcoming  open orders due in the next 7 days, and
//                          overdue ones, from vw_upcoming_orders (US-6.5)
//   GET  /api/orders/summary  how many open orders are due today, due this
//                          week, overdue, and ready for pickup (US-8.1)
//   GET  /api/orders/:id   one order with its customer, fabrics, garments,
//                          alterations and the actions it allows (US-6.4)
//   POST /api/orders   book a new order with its fabrics, garments and
//                      design options, in one CALL to sp_create_order (US-6.1);
//                      with original_order_id it books an alteration of
//                      that order (US-6.2)
//   PATCH /api/orders/:id  change an open order's payment status (US-6.6),
//                          cancel a booked order (US-6.7), deliver a
//                          ready, paid order (US-6.8), or change an open
//                          order's delivery date and price (US-6.9)
//
// The order is for one person: a main account or a family member, who
// each get their own orders (decision D11). It starts as 'booked'; the
// database sets that (trg_orders_rules), and later statuses follow the
// garments (trg_garment_sync_order).

import { Router } from 'express';

import { query } from '../db.js';
import {
  badRequest,
  date,
  HttpError,
  id,
  list,
  notFound,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  text,
} from '../validate.js';

const router = Router();

const DATES_WRONG_WAY = 'The delivery date must be on or after the order date.';
const PAYMENT_WRONG = 'Payment must be unpaid, advance or paid.';
const ONE_AT_A_TIME = 'Change one thing at a time: the status, the payment, or the delivery date and price.';
const NOTHING_TO_CHANGE =
  'Send what to change: payment_status, status ("cancelled" or "delivered"), or delivery_date and total_price.';

const STATUS_FILTERS = ['open', 'all', ...ORDER_STATUSES];
const DUE_FILTERS = ['today', 'week', 'overdue'];

const isBlank = (value) => value === undefined || value === null || (typeof value === 'string' && !value.trim());
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// The price the tailor typed: a number, or its digits as text, 0 or more,
// with at most 2 decimals (total_price is NUMERIC(10,2)).
function price(value) {
  if (isBlank(value)) throw badRequest('Enter the price.');
  const typed = typeof value === 'string' ? value.trim() : value;
  if (typeof typed === 'string' && /^-(\d+\.?\d*|\.\d+)$/.test(typed)) throw badRequest("The price can't be negative.");
  const valid = typeof typed === 'number' || (typeof typed === 'string' && /^(\d+\.?\d*|\.\d+)$/.test(typed));
  const number = valid ? Number(typed) : NaN;
  if (!Number.isFinite(number)) throw badRequest('The price must be a number, like 4500.');
  if (number < 0) throw badRequest("The price can't be negative.");
  if (number >= 100_000_000) throw badRequest('The price must be less than 100,000,000.');
  if (Math.round(number * 100) / 100 !== number) throw badRequest('The price can have at most 2 decimal places.');
  return number;
}

function fabricsOf(value) {
  if (value === undefined || value === null) throw badRequest('Add at least one fabric to the order.');
  const fabrics = list(value, 'Fabrics');
  if (fabrics.length === 0) throw badRequest('Add at least one fabric to the order.');
  return fabrics.map((fabric, index) => {
    const label = `Fabric ${index + 1}`;
    if (!isObject(fabric)) throw badRequest(`${label} needs a type and a colour.`);
    return {
      fabric_type: text(fabric.fabric_type, `${label} type`, { max: 50 }),
      color: text(fabric.color, `${label} colour`, { max: 30 }),
    };
  });
}

function garmentsOf(value, fabrics) {
  if (value === undefined || value === null) throw badRequest('Add at least one garment to the order.');
  const garments = list(value, 'Garments');
  if (garments.length === 0) throw badRequest('Add at least one garment to the order.');
  return garments.map((garment, index) => {
    const n = index + 1;
    if (!isObject(garment)) throw badRequest(`Garment ${n} needs a type and a fabric.`);
    if (isBlank(garment.garment_type_id)) throw badRequest(`Choose a type for garment ${n}.`);
    const garmentTypeId = id(garment.garment_type_id, `Garment ${n} type`);

    if (isBlank(garment.fabric_index)) throw badRequest(`Choose a fabric for garment ${n}.`);
    const fabricIndex = garment.fabric_index;
    if (!Number.isInteger(fabricIndex) || fabricIndex < 0 || fabricIndex >= fabrics.length) {
      throw badRequest(`Garment ${n} must use one of the fabrics added to this order.`);
    }

    const optionIds = isBlank(garment.option_ids) ? [] : list(garment.option_ids, `Garment ${n} options`);
    return {
      garment_type_id: garmentTypeId,
      fabric_index: fabricIndex,
      option_ids: optionIds.map((optionId) => id(optionId, `Garment ${n} option`)),
      notes: text(garment.notes, `Garment ${n} notes`, { required: false, max: 1000 }),
    };
  });
}

// Each garment's type must exist, and its options must be the type's own,
// each once, and at most one per category ("Collar: Band or Shirt").
async function checkTypesAndOptions(garments) {
  const typeIds = [...new Set(garments.map((g) => g.garment_type_id))];
  const { rows } = await query(
    `SELECT gt.garment_type_id, gt.type_name, co.option_id, co.category, co.option_name
     FROM   garment_type gt
     LEFT   JOIN customization_option co ON co.garment_type_id = gt.garment_type_id
     WHERE  gt.garment_type_id = ANY($1::int[])`,
    [typeIds],
  );
  const types = new Map();
  for (const row of rows) {
    if (!types.has(row.garment_type_id)) types.set(row.garment_type_id, { name: row.type_name, options: new Map() });
    if (row.option_id !== null) types.get(row.garment_type_id).options.set(row.option_id, row);
  }

  garments.forEach((garment, index) => {
    const n = index + 1;
    const type = types.get(garment.garment_type_id);
    if (!type) throw new HttpError(404, `The garment type of garment ${n} was not found.`);
    const chosen = new Map(); // category -> option
    const seen = new Set();
    for (const optionId of garment.option_ids) {
      const option = type.options.get(optionId);
      if (!option) throw badRequest(`Garment ${n}: option ${optionId} is not one of the ${type.name} options.`);
      if (seen.has(optionId)) throw badRequest(`Garment ${n}: ${option.option_name} is chosen twice.`);
      seen.add(optionId);
      const other = chosen.get(option.category);
      if (other) {
        throw badRequest(
          `Garment ${n} can have only one ${option.category} option: ${other.option_name} or ${option.option_name}, not both.`,
        );
      }
      chosen.set(option.category, option);
    }
  });
}

// The order list. Every filter is optional:
//   status   open (the default), all, or one status
//   payment  unpaid, advance or paid
//   due      today, week (today and the next 7 days) or overdue
//   q        an order number ("12" or "#12"), part of a phone number, or
//            part of the customer's name
// Open orders come first, by delivery date. A family member's order shows
// the family's phone, and is found by it.
router.get('/', async (req, res) => {
  const status = isBlank(req.query.status) ? 'open' : req.query.status;
  if (!STATUS_FILTERS.includes(status)) {
    throw badRequest('Status must be open, all, booked, cutting, stitching, ready, delivered or cancelled.');
  }
  const payment = isBlank(req.query.payment) ? null : req.query.payment;
  if (payment !== null && !PAYMENT_STATUSES.includes(payment)) throw badRequest(PAYMENT_WRONG);
  const due = isBlank(req.query.due) ? null : req.query.due;
  if (due !== null && !DUE_FILTERS.includes(due)) throw badRequest('Due must be today, week or overdue.');

  const search = (text(req.query.q, 'Search', { required: false, max: 100 }) ?? '').replace(/^#\s*/, '');
  const isNumberSearch = /^[\d\s-]+$/.test(search) && /\d/.test(search);
  const digits = isNumberSearch ? search.replace(/\D/g, '') : null;
  // % and _ typed by the tailor are searched for as themselves.
  const name = !isNumberSearch && search ? search.replace(/[\\%_]/g, '\\$&') : null;

  // Delivered and cancelled orders are closed; every other status is open.
  // "week" is the same 7 days as vw_upcoming_orders. The order whose
  // number was typed comes first.
  const { rows } = await query(
    `SELECT o.order_id, o.order_type, o.original_order_id,
            o.customer_id, c.name AS customer_name, COALESCE(c.phone, m.phone) AS phone,
            c.main_account_id, m.name AS main_account_name,
            o.order_date, o.delivery_date, o.delivery_date - CURRENT_DATE AS days_left,
            (o.delivery_date < CURRENT_DATE AND o.status NOT IN ('delivered', 'cancelled')) AS overdue,
            o.number_of_garments, o.total_price, o.status, o.payment_status
     FROM   orders o
     JOIN   customer c      ON c.customer_id = o.customer_id
     LEFT   JOIN customer m ON m.customer_id = c.main_account_id
     WHERE  ($1 = 'all' OR o.status = $1
             OR ($1 = 'open' AND o.status NOT IN ('delivered', 'cancelled')))
     AND    ($2::text IS NULL OR o.payment_status = $2)
     AND    ($3::text IS NULL
             OR ($3 = 'today'   AND o.delivery_date = CURRENT_DATE)
             OR ($3 = 'week'    AND o.delivery_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 7)
             OR ($3 = 'overdue' AND o.delivery_date < CURRENT_DATE
                                AND o.status NOT IN ('delivered', 'cancelled')))
     AND    ($4::text IS NULL OR o.order_id::text = $4 OR COALESCE(c.phone, m.phone) LIKE '%' || $4 || '%')
     AND    ($5::text IS NULL OR c.name ILIKE '%' || $5 || '%')
     ORDER  BY (o.order_id::text IS NOT DISTINCT FROM $4) DESC,
              (o.status NOT IN ('delivered', 'cancelled')) DESC,
              o.delivery_date, o.order_id`,
    [status, payment, due, digits, name],
  );
  res.json(rows);
});

const allowed = { allowed: true };
const refused = (reason) => ({ allowed: false, reason });

// What can be done to the order now, with the reason when something can't.
// The same rules as the triggers (trg_orders_rules), so the page shows only
// what the database will accept; the database still checks each change.
// The buttons come with their stories: payment US-6.6, cancel US-6.7,
// deliver US-6.8, dates and price US-6.9, alteration US-6.2, and
// assign_workers US-7.1 and change_garment_status US-7.2 (both
// trg_garment_rules), and remove_garments US-7.3 (trg_garment_delete_rules,
// with each garment's own answer in removalOf).
function actionsFor(order, garments) {
  const n = order.order_id;
  if (order.status === 'delivered' || order.status === 'cancelled') {
    const locked = refused(`Order ${n} is ${order.status}, so it can no longer be changed.`);
    const garmentsLocked = refused(`Order ${n} is ${order.status}, so its garments can no longer be changed.`);
    return {
      change_payment: locked,
      edit: locked,
      cancel: locked,
      deliver: locked,
      assign_workers: garmentsLocked,
      change_garment_status: garmentsLocked,
      remove_garments: refused(`Order ${n} is ${order.status}, so its garments can no longer be removed.`),
      new_alteration:
        order.status === 'delivered'
          ? allowed
          : refused(`Only delivered orders can be altered. Order ${n} was cancelled.`),
    };
  }

  const missing = [];
  if (order.status !== 'ready') {
    const left = garments.filter((garment) => garment.status !== 'completed').length;
    const total = `${garments.length} garment${garments.length === 1 ? '' : 's'}`;
    missing.push(`${left} of ${total} ${left === 1 ? 'is' : 'are'} not completed yet`);
  }
  if (order.payment_status !== 'paid') missing.push("the payment isn't marked as paid");

  return {
    change_payment: allowed,
    edit: allowed,
    cancel:
      order.status === 'booked'
        ? allowed
        : refused(`Order ${n} can't be cancelled because cutting has already started.`),
    deliver: missing.length === 0 ? allowed : refused(`Order ${n} can't be delivered yet: ${missing.join(', and ')}.`),
    assign_workers: allowed,
    change_garment_status: allowed,
    remove_garments: allowed,
    new_alteration: refused(`Only delivered orders can be altered. Order ${n} is still ${order.status}.`),
  };
}

// Whether one garment can be removed now (US-7.3), with the same rules as
// trg_garment_delete_rules: the order is open, work on the garment hasn't
// started, and it isn't the order's last garment.
function removalOf(order, garment, count) {
  const n = order.order_id;
  if (order.status === 'delivered' || order.status === 'cancelled') {
    return refused(`Order ${n} is ${order.status}, so its garments can no longer be removed.`);
  }
  if (garment.status !== 'not_started') {
    return refused(`Garment ${garment.garment_id} can't be removed because work on it has already started.`);
  }
  if (count === 1) return refused(`An order needs at least one garment. Cancel order ${n} instead.`);
  return allowed;
}

// The Home screen's counts, each the number of orders the order list shows
// with the same filter: open orders due today (due=today), due today or in
// the next 7 days (due=week), overdue (due=overdue), and ready for pickup
// (status=ready). Declared before /:id, so "summary" isn't read as an id.
router.get('/summary', async (req, res) => {
  const { rows } = await query(
    `SELECT count(*) FILTER (WHERE delivery_date = CURRENT_DATE)::int                          AS due_today,
            count(*) FILTER (WHERE delivery_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 7)::int AS due_this_week,
            count(*) FILTER (WHERE delivery_date < CURRENT_DATE)::int                           AS overdue,
            count(*) FILTER (WHERE status = 'ready')::int                                      AS ready
     FROM   orders
     WHERE  status NOT IN ('delivered', 'cancelled')`,
  );
  res.json(rows[0]);
});

// Open orders due in the next 7 days, overdue ones included, soonest first.
// vw_upcoming_orders leaves out delivered and cancelled orders, gives a
// family member's order the family's phone, and counts the days left; the
// main account's name is added so a family member is shown as on Orders.
// Declared before /:id, so "upcoming" isn't read as an order id.
router.get('/upcoming', async (req, res) => {
  const { rows } = await query(
    `SELECT u.order_id, u.order_type, u.customer_id, u.customer_name, u.phone, c.main_account_id,
            m.name AS main_account_name, u.order_date, u.delivery_date, u.days_left,
            u.days_left < 0 AS overdue, u.number_of_garments, u.total_price, u.status, u.payment_status
     FROM   vw_upcoming_orders u
     JOIN   customer c      ON c.customer_id = u.customer_id
     LEFT   JOIN customer m ON m.customer_id = c.main_account_id
     ORDER  BY u.delivery_date, u.order_id`,
  );
  res.json(rows);
});

// Everything about one order. A family member's order shows the family's
// phone and address. Each garment's options come from vw_garment_details
// as "Collar: Band, Cuff: Round".
router.get('/:id', async (req, res) => {
  const orderId = id(req.params.id, 'Order id');
  const { rows } = await query(
    `SELECT o.order_id, o.order_type, o.original_order_id,
            o.customer_id, c.name AS customer_name, c.main_account_id, m.name AS main_account_name,
            COALESCE(c.phone, m.phone) AS phone, COALESCE(c.address, m.address) AS address,
            o.order_date, o.delivery_date, o.delivery_date - CURRENT_DATE AS days_left,
            (o.delivery_date < CURRENT_DATE AND o.status NOT IN ('delivered', 'cancelled')) AS overdue,
            o.number_of_garments, o.total_price, o.status, o.payment_status
     FROM   orders o
     JOIN   customer c      ON c.customer_id = o.customer_id
     LEFT   JOIN customer m ON m.customer_id = c.main_account_id
     WHERE  o.order_id = $1`,
    [orderId],
  );
  if (rows.length === 0) throw notFound('Order');
  const order = rows[0];

  const fabrics = await query('SELECT fabric_id, fabric_type, color FROM fabric WHERE order_id = $1 ORDER BY fabric_id', [
    orderId,
  ]);
  const garments = await query(
    `SELECT garment_id, garment_type_id, type_name, fabric_id, fabric_type, color,
            worker_id, worker_name, worker_role, status, notes, options
     FROM   vw_garment_details
     WHERE  order_id = $1
     ORDER  BY garment_id`,
    [orderId],
  );
  const alterations = await query(
    `SELECT order_id, order_date, delivery_date, status
     FROM   orders
     WHERE  original_order_id = $1
     ORDER  BY order_id`,
    [orderId],
  );

  res.json({
    ...order,
    fabrics: fabrics.rows,
    garments: garments.rows.map((garment) => ({
      ...garment,
      remove: removalOf(order, garment, garments.rows.length),
    })),
    alterations: alterations.rows,
    actions: actionsFor(order, garments.rows),
  });
});

// Body:
// {
//   "customer_id": 4,
//   "order_date": "2026-12-05",          (optional: today if left out)
//   "delivery_date": "2026-12-15",
//   "total_price": 4500,
//   "payment_status": "advance",         (unpaid, advance or paid)
//   "fabrics":  [{ "fabric_type": "Lawn", "color": "White" }],
//   "garments": [{ "garment_type_id": 2, "fabric_index": 0,
//                  "option_ids": [5, 9], "notes": "Loose fit" }]
// }
// fabric_index is the garment's fabric's place in "fabrics", from 0.
// Replies 201 with { order_id }.
router.post('/', async (req, res) => {
  const body = isObject(req.body) ? req.body : {};

  const customerId = id(body.customer_id, 'Customer');
  const customer = await query('SELECT 1 FROM customer WHERE customer_id = $1', [customerId]);
  if (customer.rowCount === 0) throw notFound('Customer');

  // An alteration names the order it alters: a delivered order of the same
  // customer. trg_orders_rules enforces this too; it is checked here first
  // so the reasons read as they do on the order page (actionsFor).
  const originalId =
    body.original_order_id === undefined || body.original_order_id === null
      ? null
      : id(body.original_order_id, 'Original order');
  if (originalId !== null) {
    const { rows: found } = await query('SELECT customer_id, status FROM orders WHERE order_id = $1', [originalId]);
    const original = found[0];
    if (!original) throw notFound('Original order');
    if (original.customer_id !== customerId) {
      throw new HttpError(409, `Order ${originalId} belongs to a different customer, so it can't be altered for this one.`);
    }
    if (original.status !== 'delivered') {
      const why = original.status === 'cancelled' ? 'was cancelled' : `is still ${original.status}`;
      throw new HttpError(409, `Only delivered orders can be altered. Order ${originalId} ${why}.`);
    }
  }

  const orderDate = date(body.order_date, 'Order date', { required: false });
  const deliveryDate = date(body.delivery_date, 'Delivery date');
  // Without an order date the database uses today, and chk_orders_dates
  // gives the same message.
  if (orderDate && deliveryDate < orderDate) throw badRequest(DATES_WRONG_WAY);
  const totalPrice = price(body.total_price);
  if (!PAYMENT_STATUSES.includes(body.payment_status)) throw badRequest(PAYMENT_WRONG);

  const fabrics = fabricsOf(body.fabrics);
  const garments = garmentsOf(body.garments, fabrics);
  // Every fabric is used by at least one garment.
  fabrics.forEach((fabric, index) => {
    if (!garments.some((garment) => garment.fabric_index === index)) {
      throw badRequest(
        `Fabric ${index + 1} (${fabric.fabric_type}, ${fabric.color}) isn't used by any garment. Choose it for a garment, or remove it.`,
      );
    }
  });
  await checkTypesAndOptions(garments);

  // One CALL saves the order, its fabrics, garments and options together,
  // or nothing if any rule is broken (decision D13).
  const { rows } = await query(
    `CALL sp_create_order($1::int, $2::varchar, $3::int, $4::date, $5::date, $6::numeric, $7::varchar, $8::jsonb, $9::jsonb, NULL)`,
    [
      customerId,
      originalId === null ? 'new' : 'alteration',
      originalId,
      orderDate,
      deliveryDate,
      totalPrice,
      body.payment_status,
      JSON.stringify(fabrics),
      JSON.stringify(garments),
    ],
  );
  res.status(201).json({ order_id: rows[0].p_order_id });
});

// Changes one thing about an order:
//   { payment_status }        an open order's payment: unpaid, advance or
//                             paid (US-6.6)
//   { status: 'cancelled' }   cancels a booked order (US-6.7)
//   { status: 'delivered' }   hands a ready, paid order over, every garment
//                             together (US-6.8)
//   { delivery_date, total_price }
//                             an open order's delivery date and/or price,
//                             checked as on New order (US-6.9)
// trg_orders_rules refuses any change to a delivered or cancelled order
// ("Order 9 is delivered, so it can no longer be changed."), cancelling
// once cutting has started ("Order 9 can't be cancelled because cutting
// has already started."), and delivering before the order is ready and
// paid, all 409. The other statuses follow the garments.
router.patch('/:id', async (req, res) => {
  const orderId = id(req.params.id, 'Order id');
  const body = isObject(req.body) ? req.body : {};
  const hasStatus = body.status !== undefined;
  const hasPayment = body.payment_status !== undefined;
  const hasDetails = body.delivery_date !== undefined || body.total_price !== undefined;
  const kinds = [hasStatus, hasPayment, hasDetails].filter(Boolean).length;
  if (kinds > 1) throw badRequest(ONE_AT_A_TIME);
  if (kinds === 0) throw badRequest(NOTHING_TO_CHANGE);

  let result;
  if (hasDetails) {
    // Left out means "keep it". The dates' order is checked by
    // chk_orders_dates against the order's own order date (400).
    const deliveryDate = body.delivery_date === undefined ? null : date(body.delivery_date, 'Delivery date');
    const totalPrice = body.total_price === undefined ? null : price(body.total_price);
    result = await query(
      `UPDATE orders
       SET    delivery_date = COALESCE($1::date, delivery_date),
              total_price   = COALESCE($2::numeric, total_price)
       WHERE  order_id = $3
       RETURNING order_id, order_date, delivery_date, total_price`,
      [deliveryDate, totalPrice, orderId],
    );
  } else if (hasStatus) {
    if (body.status !== 'cancelled' && body.status !== 'delivered') {
      throw badRequest(
        'Status can only be set to "cancelled" or "delivered" here. The other statuses follow the garments.',
      );
    }
    if (body.status === 'delivered') await checkDeliverable(orderId);
    result = await query('UPDATE orders SET status = $1 WHERE order_id = $2 RETURNING order_id, status', [
      body.status,
      orderId,
    ]);
  } else {
    if (!PAYMENT_STATUSES.includes(body.payment_status)) throw badRequest(PAYMENT_WRONG);
    result = await query(
      'UPDATE orders SET payment_status = $1 WHERE order_id = $2 RETURNING order_id, payment_status',
      [body.payment_status, orderId],
    );
  }
  if (result.rows.length === 0) throw notFound('Order');
  res.json(result.rows[0]);
});

// Before delivering, says everything that's missing at once ("Order 9
// can't be delivered yet: 2 of 3 garments are not completed yet, and the
// payment isn't marked as paid."), the same reason the order page shows.
// The trigger only names the first problem, and still has the last word.
async function checkDeliverable(orderId) {
  const { rows } = await query('SELECT order_id, status, payment_status FROM orders WHERE order_id = $1', [orderId]);
  if (rows.length === 0) throw notFound('Order');
  const garments = await query('SELECT status FROM vw_garment_details WHERE order_id = $1', [orderId]);
  const deliver = actionsFor(rows[0], garments.rows).deliver;
  if (!deliver.allowed) throw new HttpError(409, deliver.reason);
}

export default router;
