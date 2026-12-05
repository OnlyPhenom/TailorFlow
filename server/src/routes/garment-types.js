// Garment types: the kinds of clothing the shop makes, the measurements
// each one needs and its design options.
//
//   GET  /api/garment-types       every type, with its number of measurements and options
//   POST /api/garment-types       add a type with its measurements and options
//   GET  /api/garment-types/:id   one type: its measurements, and its options by category
//   PUT  /api/garment-types/:id   edit a type: rename it, and add, rename or remove
//                                 its measurements and options (US-3.2)
//
// The database enforces the same rules with uq_garment_type_name (names
// unique regardless of capitals), uq_gm_type_name and uq_co_type_cat_name.

import { Router } from 'express';

import { query, withTransaction } from '../db.js';
import { badRequest, HttpError, id, list, notFound, optionalId, text } from '../validate.js';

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

// The type's name, measurements and options from a request, checked.
// Adding sends plain names. Editing sends objects, where a measurement or
// option that already exists carries its id and a new one has none.
// Returns { typeName, measurements: [{ id, name }],
//           categories: [{ category, options: [{ id, name }] }] }.
function readType(body, { editing }) {
  const typeName = text(body.type_name, 'Name', { max: MAX });

  const measurements = list(body.measurements ?? [], 'Measurements').map((item) =>
    editing
      ? {
          id: optionalId(item?.garment_measurement_id, 'Measurement id'),
          name: text(item?.measurement_name, 'Each measurement name', { max: MAX }),
        }
      : { id: null, name: text(item, 'Each measurement name', { max: MAX }) },
  );
  if (measurements.length === 0) throw badRequest('Add at least one measurement.');
  const repeatedMeasurement = firstRepeat(measurements.map((m) => m.name));
  if (repeatedMeasurement) throw badRequest(`The measurement "${repeatedMeasurement}" is listed twice.`);

  const categories = list(body.categories ?? [], 'Options').map((group) => {
    const category = text(group?.category, 'Each category name', { max: MAX });
    const options = list(group?.options ?? [], `The options for ${category}`).map((item) =>
      editing
        ? {
            id: optionalId(item?.option_id, 'Option id'),
            name: text(item?.option_name, `Each option name in ${category}`, { max: MAX }),
          }
        : { id: null, name: text(item, `Each option name in ${category}`, { max: MAX }) },
    );
    if (options.length === 0) throw badRequest(`Add at least one option to ${category}, or remove it.`);
    const repeatedOption = firstRepeat(options.map((o) => o.name));
    if (repeatedOption) throw badRequest(`The option "${repeatedOption}" is listed twice in ${category}.`);
    return { category, options };
  });
  const repeatedCategory = firstRepeat(categories.map((group) => group.category));
  if (repeatedCategory) throw badRequest(`The category "${repeatedCategory}" is listed twice.`);

  return { typeName, measurements, categories };
}

// The type that already has this name, ignoring capitals. When editing,
// the type being edited doesn't count.
async function typeNamed(typeName, exceptId = 0) {
  const { rows } = await query(
    `SELECT garment_type_id, type_name FROM garment_type
     WHERE lower(btrim(type_name)) = lower($1) AND garment_type_id <> $2`,
    [typeName, exceptId],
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
  const { typeName, measurements, categories } = readType(req.body ?? {}, { editing: false });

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
      for (const { name } of measurements) {
        await client.query('INSERT INTO garment_measurement (garment_type_id, measurement_name) VALUES ($1, $2)', [
          newId,
          name,
        ]);
      }
      for (const { category, options } of categories) {
        for (const { name } of options) {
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
// `uses` says how many recorded measurements use each measurement, and how
// many garments use each option; anything in use can't be removed.
router.get('/:id', async (req, res) => {
  const garmentTypeId = id(req.params.id, 'Garment type id');
  const type = await query('SELECT garment_type_id, type_name FROM garment_type WHERE garment_type_id = $1', [
    garmentTypeId,
  ]);
  if (type.rowCount === 0) throw notFound('Garment type');

  const measurements = await query(
    `SELECT gm.garment_measurement_id, gm.measurement_name,
            (SELECT count(*) FROM measurement m WHERE m.garment_measurement_id = gm.garment_measurement_id) AS uses
     FROM   garment_measurement gm
     WHERE  gm.garment_type_id = $1
     ORDER  BY gm.garment_measurement_id`,
    [garmentTypeId],
  );
  const categories = await query(
    `SELECT co.category,
            json_agg(json_build_object('option_id', co.option_id, 'option_name', co.option_name,
                                       'uses', (SELECT count(*) FROM garment_customization gc
                                                WHERE gc.option_id = co.option_id))
                     ORDER BY co.option_id) AS options
     FROM   customization_option co
     WHERE  co.garment_type_id = $1
     GROUP  BY co.category
     ORDER  BY min(co.option_id)`,
    [garmentTypeId],
  );
  res.json({ ...type.rows[0], measurements: measurements.rows, categories: categories.rows });
});

// ---- Edit (US-3.2) -----------------------------------------------------------

const changed = () =>
  new HttpError(
    409,
    'Someone else changed this garment type while you were editing. Load the latest details and make your change again.',
    { changed: true },
  );

// The type as the form was opened with it (the GET reply), so a save that
// would overwrite someone else's change is refused.
function readOriginal(body) {
  const value = body.original;
  const ok =
    value &&
    typeof value === 'object' &&
    typeof value.type_name === 'string' &&
    Array.isArray(value.measurements) &&
    Array.isArray(value.categories);
  if (!ok) throw badRequest('The edit must include the garment type as it was when the form was opened.');
  return value;
}

// One text form of a type's name, measurements and options, to compare
// what the form started from with what is stored now.
function snapshot(typeName, measurements, options) {
  return JSON.stringify([
    typeName,
    measurements.map((m) => [Number(m.garment_measurement_id), m.measurement_name]).sort((a, b) => a[0] - b[0]),
    options.map((o) => [Number(o.option_id), o.category, o.option_name]).sort((a, b) => a[0] - b[0]),
  ]);
}

function originalSnapshot(original) {
  try {
    const options = original.categories.flatMap((c) => c.options.map((o) => ({ ...o, category: c.category })));
    return snapshot(original.type_name, original.measurements, options);
  } catch {
    throw badRequest('The edit must include the garment type as it was when the form was opened.');
  }
}

// "Chest is used in 3 recorded measurements" and the like, for everything
// the edit would remove that is in use.
function inUseMessage(items) {
  const parts = items.map((item) =>
    item.kind === 'measurement'
      ? `the measurement "${item.name}" is used in ${item.uses} recorded measurement${item.uses === 1 ? '' : 's'}`
      : `the option "${item.name}" (${item.category}) is used by ${item.uses} garment${item.uses === 1 ? '' : 's'}`,
  );
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
  return `This can't be saved: ${list}. Something in use can't be removed, but it can be renamed.`;
}

// Body: { type_name, measurements: [{ garment_measurement_id?, measurement_name }],
//         categories: [{ category, options: [{ option_id?, option_name }] }],
//         original: the GET reply the form was opened with }
//
// Measurements and options with an id are kept (and renamed if their name
// changed); those without are added; stored ones left out are removed,
// unless they are in use. Renaming a category renames it for all its
// options. Everything is saved in one transaction.
router.put('/:id', async (req, res) => {
  const garmentTypeId = id(req.params.id, 'Garment type id');
  const body = req.body ?? {};
  const { typeName, measurements, categories } = readType(body, { editing: true });
  const before = originalSnapshot(readOriginal(body));

  const found = await query('SELECT 1 FROM garment_type WHERE garment_type_id = $1', [garmentTypeId]);
  if (found.rowCount === 0) throw notFound('Garment type');
  const existing = await typeNamed(typeName, garmentTypeId);
  if (existing) throw duplicateType(existing);

  try {
    await withTransaction(async (client) => {
      // Locking the type row makes two edits of the same type wait for each other.
      const type = await client.query(
        'SELECT type_name FROM garment_type WHERE garment_type_id = $1 FOR UPDATE',
        [garmentTypeId],
      );
      if (type.rowCount === 0) throw notFound('Garment type');
      const stored = await client.query(
        `SELECT gm.garment_measurement_id, gm.measurement_name,
                (SELECT count(*) FROM measurement m WHERE m.garment_measurement_id = gm.garment_measurement_id) AS uses
         FROM   garment_measurement gm WHERE gm.garment_type_id = $1`,
        [garmentTypeId],
      );
      const storedOptions = await client.query(
        `SELECT co.option_id, co.category, co.option_name,
                (SELECT count(*) FROM garment_customization gc WHERE gc.option_id = co.option_id) AS uses
         FROM   customization_option co WHERE co.garment_type_id = $1`,
        [garmentTypeId],
      );
      if (snapshot(type.rows[0].type_name, stored.rows, storedOptions.rows) !== before) throw changed();

      // Every id sent must belong to this type, and appear only once.
      const keptMeasurements = new Map(stored.rows.map((m) => [m.garment_measurement_id, m]));
      const keptOptions = new Map(storedOptions.rows.map((o) => [o.option_id, o]));
      const seen = new Set();
      for (const m of measurements.filter((m) => m.id)) {
        if (!keptMeasurements.has(m.id) || seen.has(`m${m.id}`)) {
          throw badRequest(`Measurement ${m.id} is not part of this garment type.`);
        }
        seen.add(`m${m.id}`);
      }
      // A category may be renamed, but an option can't move to another category.
      const renamedTo = new Map();
      for (const group of categories) {
        for (const o of group.options.filter((o) => o.id)) {
          const was = keptOptions.get(o.id);
          if (!was || seen.has(`o${o.id}`)) throw badRequest(`Option ${o.id} is not part of this garment type.`);
          seen.add(`o${o.id}`);
          const target = renamedTo.get(was.category);
          if (target !== undefined && target !== group) {
            throw badRequest(`"${o.name}" can't move to another category. Remove it and add it there instead.`);
          }
          renamedTo.set(was.category, group);
        }
      }
      const groupsFrom = new Map();
      for (const [from, group] of renamedTo) {
        if (groupsFrom.has(group)) {
          throw badRequest(`"${group.category}" can't take options from two categories. Keep them in their own.`);
        }
        groupsFrom.set(group, from);
      }

      // What the edit removes, refused if any of it is in use.
      const removedMeasurements = stored.rows.filter((m) => !seen.has(`m${m.garment_measurement_id}`));
      const removedOptions = storedOptions.rows.filter((o) => !seen.has(`o${o.option_id}`));
      const inUse = [
        ...removedMeasurements
          .filter((m) => m.uses > 0)
          .map((m) => ({ kind: 'measurement', id: m.garment_measurement_id, name: m.measurement_name, uses: m.uses })),
        ...removedOptions
          .filter((o) => o.uses > 0)
          .map((o) => ({ kind: 'option', id: o.option_id, name: o.option_name, category: o.category, uses: o.uses })),
      ];
      if (inUse.length > 0) throw new HttpError(409, inUseMessage(inUse), { in_use: inUse });

      for (const m of removedMeasurements) {
        await client.query('DELETE FROM garment_measurement WHERE garment_measurement_id = $1', [
          m.garment_measurement_id,
        ]);
      }
      for (const o of removedOptions) {
        await client.query('DELETE FROM customization_option WHERE option_id = $1', [o.option_id]);
      }

      // Renames. Names are unique within the type, so swapping two names
      // would clash halfway; each renamed row first gets a placeholder
      // name that can't clash ("#" and its id), then its new name.
      const renamedMeasurements = measurements.filter(
        (m) => m.id && keptMeasurements.get(m.id).measurement_name !== m.name,
      );
      const renamedOptions = categories.flatMap((group) =>
        group.options
          .filter((o) => o.id)
          .filter((o) => {
            const was = keptOptions.get(o.id);
            return was.option_name !== o.name || was.category !== group.category;
          })
          .map((o) => ({ ...o, category: group.category })),
      );
      for (const m of renamedMeasurements) {
        await client.query('UPDATE garment_measurement SET measurement_name = $1 WHERE garment_measurement_id = $2', [
          `#${m.id}`,
          m.id,
        ]);
      }
      for (const o of renamedOptions) {
        await client.query('UPDATE customization_option SET option_name = $1 WHERE option_id = $2', [`#${o.id}`, o.id]);
      }
      for (const m of renamedMeasurements) {
        await client.query('UPDATE garment_measurement SET measurement_name = $1 WHERE garment_measurement_id = $2', [
          m.name,
          m.id,
        ]);
      }
      for (const o of renamedOptions) {
        await client.query('UPDATE customization_option SET category = $1, option_name = $2 WHERE option_id = $3', [
          o.category,
          o.name,
          o.id,
        ]);
      }

      // Additions, in the order they are listed.
      for (const m of measurements.filter((m) => !m.id)) {
        await client.query('INSERT INTO garment_measurement (garment_type_id, measurement_name) VALUES ($1, $2)', [
          garmentTypeId,
          m.name,
        ]);
      }
      for (const group of categories) {
        for (const o of group.options.filter((o) => !o.id)) {
          await client.query(
            'INSERT INTO customization_option (garment_type_id, category, option_name) VALUES ($1, $2, $3)',
            [garmentTypeId, group.category, o.name],
          );
        }
      }

      if (type.rows[0].type_name !== typeName) {
        await client.query('UPDATE garment_type SET type_name = $1 WHERE garment_type_id = $2', [
          typeName,
          garmentTypeId,
        ]);
      }
    });
  } catch (error) {
    // Someone else took this name between the check and the update.
    if (error.constraint === 'uq_garment_type_name') {
      const winner = await typeNamed(typeName, garmentTypeId);
      if (winner) throw duplicateType(winner);
    }
    // Something was used (a measurement recorded, an option chosen) between
    // the check and the removal.
    if (error.code === '23503') throw changed();
    throw error;
  }
  res.json({ garment_type_id: garmentTypeId });
});

export default router;
