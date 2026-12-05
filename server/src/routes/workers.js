// Workers: the people garments are assigned to.
//
//   GET  /api/workers       every worker, by name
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

router.get('/', async (req, res) => {
  const { rows } = await query(
    'SELECT worker_id, name, phone, role, available FROM worker ORDER BY lower(name), worker_id',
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
