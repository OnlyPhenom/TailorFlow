// Garments: each piece of clothing in an order.
//
//   PATCH /api/garments/:id  assign the garment to a worker, or give it to
//                            another one (US-7.1)
//
// trg_garment_rules checks the rest: a worker marked unavailable can't be
// given new work, and the garments of a delivered or cancelled order can
// no longer be changed (both 409).

import { Router } from 'express';

import { query } from '../db.js';
import { badRequest, id, notFound } from '../validate.js';

const router = Router();

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Body: { "worker_id": 7 }. A garment has one worker, so this replaces the
// one it had. Replies with the garment's worker and their role.
router.patch('/:id', async (req, res) => {
  const garmentId = id(req.params.id, 'Garment id');
  const body = isObject(req.body) ? req.body : {};
  if (body.worker_id === undefined || body.worker_id === null || body.worker_id === '') {
    throw badRequest('Choose a worker.');
  }
  const workerId = id(body.worker_id, 'Worker');

  const worker = await query('SELECT worker_id, name, role FROM worker WHERE worker_id = $1', [workerId]);
  if (worker.rows.length === 0) throw notFound('Worker');

  const { rows } = await query('UPDATE garment SET worker_id = $1 WHERE garment_id = $2 RETURNING garment_id, status', [
    workerId,
    garmentId,
  ]);
  if (rows.length === 0) throw notFound('Garment');
  const { name, role } = worker.rows[0];
  res.json({ ...rows[0], worker_id: workerId, worker_name: name, worker_role: role });
});

export default router;
