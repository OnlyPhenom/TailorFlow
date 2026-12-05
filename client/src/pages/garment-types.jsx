// Garment types: the list, adding a type with its measurements and design
// options (US-3.1), editing one (US-3.2), and one type's details.

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { api } from '../api.js';
import { EmptyState, ErrorMessage, Loaded, Loading } from '../components/States.jsx';
import { useApi } from '../useApi.js';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// ---- List ------------------------------------------------------------------

export function GarmentTypesPage() {
  const result = useApi('/garment-types');
  return (
    <>
      <div className="page-header">
        <h1>Garment types</h1>
        <Link className="button" to="/garment-types/new">
          + Add garment type
        </Link>
      </div>
      <Loaded
        result={result}
        isEmpty={(rows) => rows.length === 0}
        empty={
          <EmptyState
            title="No garment types yet"
            action={
              <Link className="button" to="/garment-types/new">
                + Add garment type
              </Link>
            }
          >
            Add the kinds of clothing you make, with the measurements each one needs.
          </EmptyState>
        }
      >
        {(rows) => (
          <ul className="results" aria-label="All garment types">
            {rows.map((type) => (
              <li key={type.garment_type_id} className="result result-main">
                <Link className="result-name" to={`/garment-types/${type.garment_type_id}`}>
                  {type.type_name}
                </Link>
                <span className="muted">
                  {plural(type.measurement_count, 'measurement')} · {plural(type.option_count, 'option')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
    </>
  );
}

// ---- Add and edit ----------------------------------------------------------

// Each row has its own key, so removing a row keeps what was typed in the
// others. Rows loaded for an edit also carry their id and how often they
// are used.
let nextKey = 1;
const newRow = (value = '', id = null, uses = 0) => ({ key: nextKey++, value, id, uses });
const newCategory = (name = '', options = [newRow()]) => ({ key: nextKey++, name, options });

const filled = (rows) => rows.filter((row) => row.value.trim());
const inUse = (row) => row.uses > 0;

// The key of each row whose name already appeared above it, ignoring capitals.
function repeats(rows) {
  const seen = new Set();
  const found = new Set();
  rows.forEach((row) => {
    const name = row.value.trim().toLowerCase();
    if (!name) return;
    if (seen.has(name)) found.add(row.key);
    seen.add(name);
  });
  return found;
}

// The checks the API makes too, done here first so the tailor sees every
// problem at once, next to its field. New blank rows are left out, and a
// new category with no name and no options is left out; a saved one that
// was emptied is marked instead, since leaving it out would remove it.
// Errors are kept by row key, not position, so they stay with their row
// when a row above is removed.
function check({ name, measurements, categories }) {
  const errors = { measurements: {}, categories: {} };
  if (!name.trim()) errors.name = 'Name is required.';

  if (filled(measurements).length === 0) errors.measurementList = 'Add at least one measurement.';
  for (const row of measurements) {
    if (row.id && !row.value.trim()) errors.measurements[row.key] = 'Type a name, or remove it.';
  }
  for (const key of repeats(measurements)) errors.measurements[key] = 'This measurement is listed twice.';

  const used = categories.filter((c) => c.name.trim() || filled(c.options).length > 0 || c.options.some((o) => o.id));
  categories.forEach((category) => {
    if (!used.includes(category)) return;
    const problems = { options: {} };
    if (!category.name.trim()) problems.name = 'Give this category a name.';
    if (filled(category.options).length === 0) problems.optionList = 'Add at least one option, or remove the category.';
    for (const row of category.options) {
      if (row.id && !row.value.trim()) problems.options[row.key] = 'Type a name, or remove it.';
    }
    for (const key of repeats(category.options)) problems.options[key] = 'This option is listed twice.';
    if (problems.name || problems.optionList || Object.keys(problems.options).length > 0) {
      errors.categories[category.key] = problems;
    }
  });
  for (const key of repeats(categories.map((c) => ({ key: c.key, value: c.name })))) {
    errors.categories[key] = { options: {}, ...errors.categories[key], name: 'This category is listed twice.' };
  }

  const ok =
    !errors.name &&
    !errors.measurementList &&
    Object.keys(errors.measurements).length === 0 &&
    Object.keys(errors.categories).length === 0;
  return ok ? null : errors;
}

// One text box in a list, with a Remove button (or a note saying why it
// can't be removed) and its own error.
function Row({ id, label, placeholder, value, error, note, onChange, onRemove, removeLabel }) {
  const describedBy = [note && `${id}-note`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={error ? 'row field-invalid' : 'row'}>
      <div className="row-input">
        <input
          id={id}
          aria-label={label}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          autoComplete="off"
          maxLength={50}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {onRemove && (
          <button type="button" className="button button-secondary button-small" aria-label={removeLabel} onClick={onRemove}>
            Remove
          </button>
        )}
      </div>
      {note && (
        <p className="field-hint row-note" id={`${id}-note`}>
          {note}
        </p>
      )}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

// The reply when the name is taken: a link to that type.
function DuplicateType({ error }) {
  return (
    <div className="state state-error" role="alert">
      <p className="state-text">
        {error.message} <Link to={`/garment-types/${error.data.garment_type_id}`}>Open {error.data.type_name}</Link>
      </p>
    </div>
  );
}

// The reply when someone else saved this type while the form was open.
function ChangedMeanwhile({ error, onReload }) {
  return (
    <div className="state state-error" role="alert">
      <p className="state-text">{error.message}</p>
      <button type="button" className="button button-small" onClick={onReload}>
        Load the latest details
      </button>
    </div>
  );
}

const usedIn = (uses) => `Used in ${plural(uses, 'recorded measurement')}, so it can't be removed.`;
const usedBy = (uses) => `Used by ${plural(uses, 'garment')}, so it can't be removed.`;

// The form for adding a type (start is empty) and for editing one (start
// holds its rows). `onSave(fields)` saves; a reply it throws is shown.
function GarmentTypeForm({ start, cancelTo, onSave, onReload }) {
  const [name, setName] = useState(start.name);
  const [measurements, setMeasurements] = useState(start.measurements);
  const [categories, setCategories] = useState(start.categories);
  const [errors, setErrors] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  // After + Add or Remove, the cursor goes to the new row, or to the row
  // now in the removed one's place, so a keyboard user keeps their place.
  const focusAfterRender = useRef(null);
  useEffect(() => {
    if (focusAfterRender.current) document.getElementById(focusAfterRender.current)?.focus();
    focusAfterRender.current = null;
  });
  // The rows left after removing `index`, and the id of the one to focus.
  function remove(rows, index, idPrefix, otherwise) {
    const left = rows.filter((_, i) => i !== index);
    const next = left[Math.min(index, left.length - 1)];
    focusAfterRender.current = next ? `${idPrefix}-${next.key}` : otherwise;
    return left;
  }
  function add(rows, row, idPrefix) {
    focusAfterRender.current = `${idPrefix}-${row.key}`;
    return [...rows, row];
  }

  const setMeasurement = (index, value) =>
    setMeasurements(measurements.map((row, i) => (i === index ? { ...row, value } : row)));
  const changeCategory = (index, change) =>
    setCategories(categories.map((category, i) => (i === index ? { ...category, ...change } : category)));
  const setOption = (categoryIndex, optionIndex, value) =>
    changeCategory(categoryIndex, {
      options: categories[categoryIndex].options.map((row, i) => (i === optionIndex ? { ...row, value } : row)),
    });

  async function save(event) {
    event.preventDefault();
    if (busy.current) return;

    const found = check({ name, measurements, categories });
    setErrors(found);
    setSaveError(null);
    if (found) return;

    busy.current = true;
    setSaving(true);
    try {
      await onSave({ name, measurements, categories });
    } catch (error) {
      setSaveError(error);
      busy.current = false;
      setSaving(false);
    }
  }

  const anyInUse = measurements.some(inUse) || categories.some((c) => c.options.some(inUse));
  const e = errors ?? { measurements: {}, categories: {} };
  return (
    <form className="form" onSubmit={save} noValidate>
      <div className={e.name ? 'field field-invalid' : 'field'}>
        <label htmlFor="type-name">Name</label>
        <input
          id="type-name"
          autoComplete="off"
          maxLength={50}
          placeholder="For example Kurta"
          aria-invalid={e.name ? true : undefined}
          aria-describedby={e.name ? 'type-name-error' : undefined}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        {e.name && (
          <p className="field-error" id="type-name-error">
            {e.name}
          </p>
        )}
      </div>

      {anyInUse && (
        <p className="field-hint">
          Measurements and options that customers&apos; records or orders already use can be renamed, but not removed.
        </p>
      )}

      <fieldset className="group" aria-describedby={e.measurementList ? 'measurements-error' : undefined}>
        <legend>Measurements</legend>
        <p className="field-hint">Only these are asked for when measuring a customer for this garment.</p>
        {measurements.map((row, index) => (
          <Row
            key={row.key}
            id={`measurement-${row.key}`}
            label={`Measurement ${index + 1}`}
            placeholder="Measurement, like Chest"
            value={row.value}
            error={e.measurements[row.key]}
            note={inUse(row) ? usedIn(row.uses) : null}
            onChange={(value) => setMeasurement(index, value)}
            onRemove={
              measurements.length > 1 && !inUse(row)
                ? () => setMeasurements(remove(measurements, index, 'measurement'))
                : null
            }
            removeLabel={`Remove measurement ${index + 1}`}
          />
        ))}
        {e.measurementList && (
          <p className="field-error" id="measurements-error">
            {e.measurementList}
          </p>
        )}
        <button
          type="button"
          className="button button-secondary button-small"
          onClick={() => setMeasurements(add(measurements, newRow(), 'measurement'))}
        >
          + Add measurement
        </button>
      </fieldset>

      <fieldset className="group">
        <legend>Design options</legend>
        <p className="field-hint">Optional. Group them by category, for example Collar: Band, Shirt.</p>
        {categories.map((category, index) => {
          const problems = e.categories[category.key] ?? { options: {} };
          const n = index + 1;
          const categoryInUse = category.options.some(inUse);
          return (
            <div key={category.key} className="category" role="group" aria-label={`Category ${n}`}>
              <Row
                id={`category-${category.key}`}
                label={`Category ${n} name`}
                placeholder="Category, like Collar"
                value={category.name}
                error={problems.name}
                note={categoryInUse ? "Some of its options are used by garments, so it can't be removed." : null}
                onChange={(value) => changeCategory(index, { name: value })}
                onRemove={categoryInUse ? null : () => setCategories(remove(categories, index, 'category', 'add-category'))}
                removeLabel={`Remove category ${n}`}
              />
              <div className="category-options">
                {category.options.map((row, optionIndex) => (
                  <Row
                    key={row.key}
                    id={`option-${row.key}`}
                    label={`Category ${n} option ${optionIndex + 1}`}
                    placeholder="Option, like Band"
                    value={row.value}
                    error={problems.options[row.key]}
                    note={inUse(row) ? usedBy(row.uses) : null}
                    onChange={(value) => setOption(index, optionIndex, value)}
                    onRemove={
                      category.options.length > 1 && !inUse(row)
                        ? () => changeCategory(index, { options: remove(category.options, optionIndex, 'option') })
                        : null
                    }
                    removeLabel={`Remove category ${n} option ${optionIndex + 1}`}
                  />
                ))}
                {problems.optionList && <p className="field-error">{problems.optionList}</p>}
                <button
                  type="button"
                  className="button button-secondary button-small"
                  onClick={() => changeCategory(index, { options: add(category.options, newRow(), 'option') })}
                >
                  + Add option
                </button>
              </div>
            </div>
          );
        })}
        <button
          type="button"
          id="add-category"
          className="button button-secondary button-small"
          onClick={() => setCategories(add(categories, newCategory(), 'category'))}
        >
          + Add category
        </button>
      </fieldset>

      {saveError?.data?.garment_type_id ? (
        <DuplicateType error={saveError} />
      ) : saveError?.data?.changed ? (
        <ChangedMeanwhile error={saveError} onReload={onReload} />
      ) : (
        saveError && <ErrorMessage error={saveError} />
      )}

      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <Link className="button button-secondary" to={cancelTo}>
          Cancel
        </Link>
      </div>
    </form>
  );
}

// Only the named categories, and only the filled rows, are sent.
const namedCategories = (categories) => categories.filter((category) => category.name.trim());

export function AddGarmentTypePage() {
  const navigate = useNavigate();
  const [start] = useState(() => ({ name: '', measurements: [newRow()], categories: [] }));

  async function create({ name, measurements, categories }) {
    const body = {
      type_name: name,
      measurements: filled(measurements).map((row) => row.value),
      categories: namedCategories(categories).map((category) => ({
        category: category.name,
        options: filled(category.options).map((row) => row.value),
      })),
    };
    const created = await api('/garment-types', { method: 'POST', body });
    navigate(`/garment-types/${created.garment_type_id}`);
  }

  return (
    <>
      <h1>Add a garment type</h1>
      <p className="lead">Its name, the measurements it needs, and its design options, such as collar styles.</p>
      <GarmentTypeForm start={start} cancelTo="/garment-types" onSave={create} />
    </>
  );
}

// The form's rows for a loaded type.
function startFrom(type) {
  return {
    name: type.type_name,
    measurements: type.measurements.map((m) => newRow(m.measurement_name, m.garment_measurement_id, m.uses)),
    categories: type.categories.map((c) =>
      newCategory(
        c.category,
        c.options.map((o) => newRow(o.option_name, o.option_id, o.uses)),
      ),
    ),
  };
}

function EditForm({ type, onReload }) {
  const navigate = useNavigate();
  const [start] = useState(() => startFrom(type));
  const path = `/garment-types/${type.garment_type_id}`;

  // Saved rows keep their id; new ones have none. Saved rows left out are
  // removed.
  async function update({ name, measurements, categories }) {
    const body = {
      type_name: name,
      measurements: filled(measurements).map((row) => ({
        garment_measurement_id: row.id ?? undefined,
        measurement_name: row.value,
      })),
      categories: namedCategories(categories).map((category) => ({
        category: category.name,
        options: filled(category.options).map((row) => ({ option_id: row.id ?? undefined, option_name: row.value })),
      })),
      original: type,
    };
    await api(path, { method: 'PUT', body });
    navigate(path);
  }

  return <GarmentTypeForm start={start} cancelTo={path} onSave={update} onReload={onReload} />;
}

export function EditGarmentTypePage() {
  const { id } = useParams();
  const { data, error, reload } = useApi(`/garment-types/${encodeURIComponent(id)}`);

  if (error?.status === 404) return <GarmentTypeNotFound id={id} />;
  if (error) return <ErrorMessage error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  return (
    <>
      <h1>Edit {data.type_name}</h1>
      <p className="lead">Rename the type, and add, rename or remove its measurements and design options.</p>
      {/* A new copy of the form when the latest details are loaded. */}
      <EditForm key={JSON.stringify(data)} type={data} onReload={reload} />
    </>
  );
}

// ---- One type --------------------------------------------------------------

function GarmentTypeNotFound({ id }) {
  return (
    <>
      <h1>Garment type not found</h1>
      <EmptyState
        title={`There is no garment type ${id}.`}
        action={
          <Link className="button" to="/garment-types">
            Go to Garment types
          </Link>
        }
      />
    </>
  );
}

export function GarmentTypePage() {
  const { id } = useParams();
  const { data, error, reload } = useApi(`/garment-types/${encodeURIComponent(id)}`);

  if (error?.status === 404) return <GarmentTypeNotFound id={id} />;
  if (error) return <ErrorMessage error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  return (
    <>
      <div className="page-header">
        <h1>{data.type_name}</h1>
        <Link className="button button-secondary" to={`/garment-types/${data.garment_type_id}/edit`}>
          Edit
        </Link>
      </div>
      <section className="section" aria-labelledby="type-measurements">
        <h2 id="type-measurements">Measurements</h2>
        <ul className="chips">
          {data.measurements.map((m) => (
            <li key={m.garment_measurement_id}>{m.measurement_name}</li>
          ))}
        </ul>
      </section>
      <section className="section" aria-labelledby="type-options">
        <h2 id="type-options">Design options</h2>
        {data.categories.length === 0 ? (
          <p className="muted">No design options.</p>
        ) : (
          <dl className="details">
            {data.categories.map((category) => (
              <div key={category.category}>
                <dt>{category.category}</dt>
                <dd>{category.options.map((o) => o.option_name).join(', ')}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      <p className="section">
        <Link to="/garment-types">← All garment types</Link>
      </p>
    </>
  );
}
