// Workers: the people garments are assigned to.
//
//   GET  /api/workers       search and filter workers, by name
//                           (?q= name or phone, ?role=, ?available=)
//   POST /api/workers       add a worker
//   GET  /api/workers/:id   one worker, with their current garments
//   PUT  /api/workers/:id   edit a worker, including marking them unavailable
//
// The database enforces the same rules with uq_worker_phone,
// chk_worker_phone, chk_worker_name and chk_worker_role.

import { Router } from 'express';

import { query } from '../db.js';
import { badRequest, boolean, HttpError, id, notFound, phone, requireAll, text, WORKER_ROLES } from '../validate.js';

const router = Router();

const ROLE_RULE = 'Role must be cutter, stitcher, embroiderer or finisher.';

// The worker who already has this phone, if any. When editing, the worker
// being edited (exceptId) doesn't count.
async function phoneOwner(digits, exceptId = 0) {
  const { rows } = await query('SELECT worker_id, name FROM worker WHERE phone = $1 AND worker_id <> $2', [
    digits,
    exceptId,
  ]);
  return rows[0];
}

// 409 with the existing worker, so the app can link to them.
function duplicatePhone(owner) {
  return new HttpError(409, 'A worker with this phone number already exists.', {
    worker_id: owner.worker_id,
    worker_name: owner.name,
  });
}

// A filter from the address: left out or empty means any.
function readRole(value) {
  const role = text(value, 'Role', { required: false })?.toLowerCase() ?? null;
  if (role !== null && !WORKER_ROLES.includes(role)) throw badRequest(ROLE_RULE);
  return role;
}

function readAvailable(value) {
  const available = text(value, 'Available', { required: false })?.toLowerCase() ?? null;
  if (available === null) return null;
  if (available !== 'true' && available !== 'false') throw badRequest('Available must be true or false.');
  return available === 'true';
}

// Search, with the same rule as for customers (US-2.2): one box for name
// or phone. Text made only of digits, spaces and dashes searches phone
// numbers; anything else searches names. Both match part of the value,
// and names ignore capitals. Role and availability narrow the list. With
// nothing given, every worker is listed.
//
// current_garments: the garments given to the worker that aren't completed,
// on orders that are still open (not delivered or cancelled).
router.get('/', async (req, res) => {
  const search = text(req.query.q, 'Search', { required: false, max: 100 }) ?? '';
  const role = readRole(req.query.role);
  const available = readAvailable(req.query.available);

  const isPhoneSearch = /^[\d\s-]+$/.test(search) && /\d/.test(search);
  const digits = isPhoneSearch ? search.replace(/\D/g, '') : null;
  // % and _ typed by the tailor are searched for as themselves.
  const name = !isPhoneSearch && search ? search.replace(/[\\%_]/g, '\\$&') : null;

  const { rows } = await query(
    `SELECT w.worker_id, w.name, w.phone, w.role, w.available,
            (SELECT count(*)
             FROM   garment g
             JOIN   fabric f ON f.fabric_id = g.fabric_id
             JOIN   orders o ON o.order_id = f.order_id
             WHERE  g.worker_id = w.worker_id
             AND    g.status <> 'completed'
             AND    o.status NOT IN ('delivered', 'cancelled')) AS current_garments
     FROM   worker w
     WHERE  ($1::text IS NULL OR w.phone LIKE '%' || $1 || '%')
     AND    ($2::text IS NULL OR w.name ILIKE '%' || $2 || '%')
     AND    ($3::text IS NULL OR w.role = $3)
     AND    ($4::boolean IS NULL OR w.available = $4)
     ORDER  BY lower(w.name), w.worker_id`,
    [digits, name, role, available],
  );
  res.json(rows);
});

// The details sent for adding or editing a worker, checked the same way
// for both. A worker is saved only when every detail is there (report
// rule). A new worker is available unless `available: false` is sent; an
// edit must say which it is, so leaving it out can't change it by accident.
function readWorker(body, { editing }) {
  requireAll({ name: body.name, phone: body.phone, role: body.role });
  const name = text(body.name, 'Name', { max: 100 });
  const digits = phone(text(body.phone, 'Phone'));
  const role = text(body.role, 'Role').toLowerCase();
  if (!WORKER_ROLES.includes(role)) throw badRequest(ROLE_RULE);
  const available = body.available === undefined && !editing ? true : boolean(body.available, 'Available');
  return { name, digits, role, available };
}

// Body: { "name": "Ali Raza", "phone": "0321-4567890", "role": "stitcher" }
router.post('/', async (req, res) => {
  const { name, digits, role, available } = readWorker(req.body ?? {}, { editing: false });

  const owner = await phoneOwner(digits);
  if (owner) throw duplicatePhone(owner);

  try {
    const { rows } = await query(
      'INSERT INTO worker (name, phone, role, available) VALUES ($1, $2, $3, $4) RETURNING worker_id',
      [name, digits, role, available],
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    // Someone else saved the same phone between the check and the insert.
    if (error.constraint === 'uq_worker_phone') {
      const winner = await phoneOwner(digits);
      if (winner) throw duplicatePhone(winner);
    }
    throw error;
  }
});

// One worker, with the garments they are working on now (the same rule as
// current_garments in the search): not completed, on an open order. The
// garments that are due first come first.
router.get('/:id', async (req, res) => {
  const workerId = id(req.params.id, 'Worker id');
  const { rows } = await query('SELECT worker_id, name, phone, role, available FROM worker WHERE worker_id = $1', [
    workerId,
  ]);
  if (rows.length === 0) throw notFound('Worker');

  const garments = await query(
    `SELECT d.garment_id, d.order_id, d.type_name, d.fabric_type, d.color, d.options, d.status,
            o.delivery_date, c.name AS customer_name
     FROM   vw_garment_details d
     JOIN   orders o   ON o.order_id = d.order_id
     JOIN   customer c ON c.customer_id = o.customer_id
     WHERE  d.worker_id = $1
     AND    d.status <> 'completed'
     AND    o.status NOT IN ('delivered', 'cancelled')
     ORDER  BY o.delivery_date, d.order_id, d.garment_id`,
    [workerId],
  );
  res.json({ ...rows[0], garments: garments.rows });
});

// The details as they were when the form was opened. The edit is saved
// only if the worker still has them, so two edits made at the same time
// can't silently undo each other (as for customers, US-2.4).
function original(body) {
  const value = body.original;
  const ok =
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    ['name', 'phone', 'role'].every((field) => typeof value[field] === 'string') &&
    typeof value.available === 'boolean';
  if (!ok) throw badRequest('The edit must include the details as they were when the form was opened.');
  return value;
}

const changed = () =>
  new HttpError(
    409,
    'Someone else changed this worker while you were editing. Load the latest details and make your change again.',
    { changed: true },
  );

// Edit, with the same checks as adding. Marking a worker unavailable only
// stops new work going to them (trg_garment_rules refuses it): the
// garments they already have stay theirs. The worker id never changes, so
// their garments stay linked.
router.put('/:id', async (req, res) => {
  const workerId = id(req.params.id, 'Worker id');
  const body = req.body ?? {};
  const found = await query('SELECT 1 FROM worker WHERE worker_id = $1', [workerId]);
  if (found.rowCount === 0) throw notFound('Worker');

  const { name, digits, role, available } = readWorker(body, { editing: true });
  const was = original(body);

  const owner = await phoneOwner(digits, workerId);
  if (owner) throw duplicatePhone(owner);

  try {
    const { rowCount } = await query(
      `UPDATE worker SET name = $1, phone = $2, role = $3, available = $4
       WHERE  worker_id = $5 AND name = $6 AND phone = $7 AND role = $8 AND available = $9`,
      [name, digits, role, available, workerId, was.name, was.phone, was.role, was.available],
    );
    if (rowCount === 0) throw changed();
  } catch (error) {
    // Someone else saved the same phone between the check and the update.
    if (error.constraint === 'uq_worker_phone') {
      const winner = await phoneOwner(digits, workerId);
      if (winner) throw duplicatePhone(winner);
    }
    throw error;
  }
  res.json({ worker_id: workerId });
});

export default router;
