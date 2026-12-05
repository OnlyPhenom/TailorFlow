// Orders.
//
//   POST /api/orders   book a new order with its fabrics, garments and
//                      design options, in one CALL to sp_create_order (US-6.1)
//
// The order is for one person: a main account or a family member, who
// each get their own orders (decision D11). It starts as 'booked'; the
// database sets that (trg_orders_rules), and later statuses follow the
// garments (trg_garment_sync_order).

import { Router } from 'express';

import { query } from '../db.js';
import { badRequest, date, HttpError, id, list, notFound, PAYMENT_STATUSES, text } from '../validate.js';

const router = Router();

const DATES_WRONG_WAY = 'The delivery date must be on or after the order date.';
const PAYMENT_WRONG = 'Payment must be unpaid, advance or paid.';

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
    `CALL sp_create_order($1::int, 'new', NULL, $2::date, $3::date, $4::numeric, $5::varchar, $6::jsonb, $7::jsonb, NULL)`,
    [
      customerId,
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

export default router;
