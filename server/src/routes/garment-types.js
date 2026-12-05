// Garment types: the kinds of clothing the shop makes, the measurements
// each one needs and its design options.
//
//   GET  /api/garment-types       every type, with its number of measurements and options
//   POST /api/garment-types       add a type with its measurements and options
//   GET  /api/garment-types/:id   one type: its measurements, and its options by category
//
// The database enforces the same rules with uq_garment_type_name (names
// unique regardless of capitals), uq_gm_type_name and uq_co_type_cat_name.

import { Router } from 'express';

import { query, withTransaction } from '../db.js';
import { badRequest, HttpError, id, list, notFound, text } from '../validate.js';

const router = Router();

const MAX = 50; // every name column is VARCHAR(50)

// The first name that appears twice, ignoring capitals and spaces around it.
function firstRepeat(names) {
  const seen = new Set();
  for (const name of names) {
    const key = name.toLowerCase();
    if (seen.has(key)) return name;
    seen.add(key);
  }
  return null;
}

// The type that already has this name, ignoring capitals.
async function typeNamed(typeName) {
  const { rows } = await query(
    'SELECT garment_type_id, type_name FROM garment_type WHERE lower(btrim(type_name)) = lower($1)',
    [typeName],
  );
  return rows[0];
}

// 409 with the existing type, so the app can link to it.
function duplicateType(existing) {
  return new HttpError(409, `There is already a garment type called ${existing.type_name}.`, {
    garment_type_id: existing.garment_type_id,
    type_name: existing.type_name,
  });
}

router.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT gt.garment_type_id, gt.type_name,
            (SELECT count(*) FROM garment_measurement gm WHERE gm.garment_type_id = gt.garment_type_id) AS measurement_count,
            (SELECT count(*) FROM customization_option co WHERE co.garment_type_id = gt.garment_type_id) AS option_count
     FROM   garment_type gt
     ORDER  BY lower(gt.type_name), gt.garment_type_id`,
  );
  res.json(rows);
});

// Body:
//   { "type_name": "Kurta",
//     "measurements": ["Length", "Chest"],
//     "categories": [{ "category": "Collar", "options": ["Band", "Shirt"] }] }
//
// Everything is checked first and then saved in one transaction, so a
// type is never saved without its measurements and options.
router.post('/', async (req, res) => {
  const body = req.body ?? {};
  const typeName = text(body.type_name, 'Name', { max: MAX });

  const measurements = list(body.measurements ?? [], 'Measurements').map((name) =>
    text(name, 'Each measurement name', { max: MAX }),
  );
  if (measurements.length === 0) throw badRequest('Add at least one measurement.');
  const repeatedMeasurement = firstRepeat(measurements);
  if (repeatedMeasurement) throw badRequest(`The measurement "${repeatedMeasurement}" is listed twice.`);

  const categories = list(body.categories ?? [], 'Options').map((group) => {
    const category = text(group?.category, 'Each category name', { max: MAX });
    const options = list(group?.options ?? [], `The options for ${category}`).map((name) =>
      text(name, `Each option name in ${category}`, { max: MAX }),
    );
    if (options.length === 0) throw badRequest(`Add at least one option to ${category}, or remove it.`);
    const repeatedOption = firstRepeat(options);
    if (repeatedOption) throw badRequest(`The option "${repeatedOption}" is listed twice in ${category}.`);
    return { category, options };
  });
  const repeatedCategory = firstRepeat(categories.map((group) => group.category));
  if (repeatedCategory) throw badRequest(`The category "${repeatedCategory}" is listed twice.`);

  const existing = await typeNamed(typeName);
  if (existing) throw duplicateType(existing);

  let garmentTypeId;
  try {
    garmentTypeId = await withTransaction(async (client) => {
      const { rows } = await client.query(
        'INSERT INTO garment_type (type_name) VALUES ($1) RETURNING garment_type_id',
        [typeName],
      );
      const newId = rows[0].garment_type_id;
      for (const name of measurements) {
        await client.query('INSERT INTO garment_measurement (garment_type_id, measurement_name) VALUES ($1, $2)', [
          newId,
          name,
        ]);
      }
      for (const { category, options } of categories) {
        for (const name of options) {
          await client.query(
            'INSERT INTO customization_option (garment_type_id, category, option_name) VALUES ($1, $2, $3)',
            [newId, category, name],
          );
        }
      }
      return newId;
    });
  } catch (error) {
    // Someone else saved a type with this name between the check and the insert.
    if (error.constraint === 'uq_garment_type_name') {
      const winner = await typeNamed(typeName);
      if (winner) throw duplicateType(winner);
    }
    throw error;
  }
  res.status(201).json({ garment_type_id: garmentTypeId });
});

// Measurements in the order they were added; categories in the order their
// first option was added, each with its options in the order added.
router.get('/:id', async (req, res) => {
  const garmentTypeId = id(req.params.id, 'Garment type id');
  const type = await query('SELECT garment_type_id, type_name FROM garment_type WHERE garment_type_id = $1', [
    garmentTypeId,
  ]);
  if (type.rowCount === 0) throw notFound('Garment type');

  const measurements = await query(
    `SELECT garment_measurement_id, measurement_name
     FROM   garment_measurement
     WHERE  garment_type_id = $1
     ORDER  BY garment_measurement_id`,
    [garmentTypeId],
  );
  const categories = await query(
    `SELECT category,
            json_agg(json_build_object('option_id', option_id, 'option_name', option_name) ORDER BY option_id) AS options
     FROM   customization_option
     WHERE  garment_type_id = $1
     GROUP  BY category
     ORDER  BY min(option_id)`,
    [garmentTypeId],
  );
  res.json({ ...type.rows[0], measurements: measurements.rows, categories: categories.rows });
});

export default router;
