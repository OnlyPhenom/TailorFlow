// Garments: each piece of clothing in an order.
//
//   PATCH /api/garments/:id  assign the garment to a worker, or give it to
//                            another one (US-7.1); or change its status
//                            (US-7.2)
//   DELETE /api/garments/:id remove a garment that hasn't been started
//                            (US-7.3)
//
// trg_garment_rules checks the rest: a worker marked unavailable can't be
// given new work, work can't start without a worker, and the garments of
// a delivered or cancelled order can no longer be changed (all 409).
// trg_garment_sync_order then moves the order to the status its garments
// imply, so it becomes ready once every garment is completed.

import { Router } from 'express';

import { query, withTransaction } from '../db.js';
import { badRequest, GARMENT_STATUSES, id, notFound } from '../validate.js';

const router = Router();

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const ONE_AT_A_TIME = 'Change one thing at a time: the worker or the status.';
const STATUS_WRONG = 'Status must be one of: not started, cutting, stitching, completed.';

// Body: { "status": "cutting" }. Any of the four, so a mistake can be put
// right. Replies with the garment's status and its order's status after.
async function changeStatus(garmentId, value, res) {
  if (!GARMENT_STATUSES.includes(value)) throw badRequest(STATUS_WRONG);
  const { rows } = await query('UPDATE garment SET status = $1 WHERE garment_id = $2 RETURNING garment_id, status, fabric_id', [
    value,
    garmentId,
  ]);
  if (rows.length === 0) throw notFound('Garment');
  const order = await query(
    'SELECT o.order_id, o.status FROM orders o JOIN fabric f ON f.order_id = o.order_id WHERE f.fabric_id = $1',
    [rows[0].fabric_id],
  );
  const { order_id: orderId, status: orderStatus } = order.rows[0];
  res.json({ garment_id: garmentId, status: rows[0].status, order_id: orderId, order_status: orderStatus });
}

// Body: { "worker_id": 7 }. A garment has one worker, so this replaces the
// one it had. Replies with the garment's worker and their role.
router.patch('/:id', async (req, res) => {
  const garmentId = id(req.params.id, 'Garment id');
  const body = isObject(req.body) ? req.body : {};
  if (body.status !== undefined) {
    if (body.worker_id !== undefined) throw badRequest(ONE_AT_A_TIME);
    return changeStatus(garmentId, body.status, res);
  }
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

// trg_garment_delete_rules refuses a garment whose work has started, the
// order's last garment ("Cancel order N instead."), and the garments of a
// delivered or cancelled order (all 409). Its options go with it (ON
// DELETE CASCADE), and so does its fabric if no other garment is made from
// it, since every fabric must be used by a garment (trg_fabric_has_garment,
// checked when the transaction commits). trg_garment_sync_order then
// recounts the order's garments and moves its status: removing the only
// garment not yet started can make the order ready. The price is kept.
router.delete('/:id', async (req, res) => {
  const garmentId = id(req.params.id, 'Garment id');
  const reply = await withTransaction(async (client) => {
    const removed = await client.query(
      `DELETE FROM garment g USING fabric f
       WHERE  g.garment_id = $1 AND f.fabric_id = g.fabric_id
       RETURNING g.garment_id, g.fabric_id, f.order_id`,
      [garmentId],
    );
    if (removed.rows.length === 0) throw notFound('Garment');
    const { fabric_id: fabricId, order_id: orderId } = removed.rows[0];
    const fabric = await client.query(
      `DELETE FROM fabric
       WHERE  fabric_id = $1 AND NOT EXISTS (SELECT 1 FROM garment WHERE fabric_id = $1)
       RETURNING fabric_id`,
      [fabricId],
    );
    const order = await client.query('SELECT status, number_of_garments FROM orders WHERE order_id = $1', [orderId]);
    return {
      garment_id: garmentId,
      order_id: orderId,
      order_status: order.rows[0].status,
      number_of_garments: order.rows[0].number_of_garments,
      fabric_removed: fabric.rows.length > 0,
    };
  });
  res.json(reply);
});

export default router;
