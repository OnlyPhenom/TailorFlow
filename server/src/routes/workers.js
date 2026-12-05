// Workers: the people garments are assigned to.
//
//   GET  /api/workers       search and filter workers, by name
//                           (?q= name or phone, ?role=, ?available=)
//   POST /api/workers       add a worker
//   GET  /api/workers/:id   one worker
//
// The database enforces the same rules with uq_worker_phone,
// chk_worker_phone, chk_worker_name and chk_worker_role.

import { Router } from 'express';

import { query } from '../db.js';
import { badRequest, boolean, HttpError, id, notFound, phone, requireAll, text, WORKER_ROLES } from '../validate.js';

const router = Router();

const ROLE_RULE = 'Role must be cutter, stitcher, embroiderer or finisher.';

// The worker who already has this phone, if any.
async function phoneOwner(digits) {
  const { rows } = await query('SELECT worker_id, name FROM worker WHERE phone = $1', [digits]);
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

// Body: { "name": "Ali Raza", "phone": "0321-4567890", "role": "stitcher" }
// A worker is added only when every detail is there (report rule), and is
// available unless `available: false` is sent.
router.post('/', async (req, res) => {
  const body = req.body ?? {};
  requireAll({ name: body.name, phone: body.phone, role: body.role });
  const name = text(body.name, 'Name', { max: 100 });
  const digits = phone(text(body.phone, 'Phone'));
  const role = text(body.role, 'Role').toLowerCase();
  if (!WORKER_ROLES.includes(role)) throw badRequest(ROLE_RULE);
  const available = body.available === undefined ? true : boolean(body.available, 'Available');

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

router.get('/:id', async (req, res) => {
  const workerId = id(req.params.id, 'Worker id');
  const { rows } = await query('SELECT worker_id, name, phone, role, available FROM worker WHERE worker_id = $1', [
    workerId,
  ]);
  if (rows.length === 0) throw notFound('Worker');
  res.json(rows[0]);
});

export default router;
