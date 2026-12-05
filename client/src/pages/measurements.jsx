// Measurements: recording a customer's measurements for one garment type
// (US-4.1).

import { useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { api } from '../api.js';
import { EmptyState, ErrorMessage, Loading } from '../components/States.jsx';
import { useApi } from '../useApi.js';
import { CustomerNotFound } from './customers.jsx';

const NOTHING_ENTERED = 'Enter at least one measurement before saving.';

// The same rules the API uses, with the same messages: a number above 0
// and below 1000, with at most 2 decimals. Empty means skipped.
function checkValue(typed, name) {
  const value = typed.trim();
  if (!value) return null;
  if (/^-(\d+\.?\d*|\.\d+)$/.test(value)) return `${name} must be greater than 0.`;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(value)) return `${name} must be a number, like 38.5.`;
  const number = Number(value);
  if (number <= 0) return `${name} must be greater than 0.`;
  if (number >= 1000) return `${name} must be less than 1000.`;
  if (Math.round(number * 100) / 100 !== number) return `${name} can have at most 2 decimal places.`;
  return null;
}

// The garment type is kept in the address (?type=2), so a reload or Back
// keeps it chosen.
export function RecordMeasurementsPage() {
  const { id } = useParams();
  const customer = useApi(`/customers/${encodeURIComponent(id)}`);
  const types = useApi('/garment-types');

  if (customer.error?.status === 404) return <CustomerNotFound id={id} />;
  const error = customer.error ?? types.error;
  if (error) {
    return (
      <ErrorMessage
        error={error}
        onRetry={() => {
          customer.reload();
          types.reload();
        }}
      />
    );
  }
  if (!customer.data || !types.data) return <Loading />;

  return (
    <>
      <h1>Record measurements</h1>
      <p className="lead">
        For <Link to={`/customers/${customer.data.customer_id}`}>{customer.data.name}</Link>
      </p>
      {types.data.length === 0 ? (
        <EmptyState
          title="No garment types yet"
          action={
            <Link className="button" to="/garment-types/new">
              + Add garment type
            </Link>
          }
        >
          Add a garment type with its measurements first.
        </EmptyState>
      ) : (
        <ChooseType customer={customer.data} types={types.data} />
      )}
    </>
  );
}

function ChooseType({ customer, types }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const chosen = types.find((type) => String(type.garment_type_id) === searchParams.get('type'));
  const fields = useApi(chosen ? `/garment-types/${chosen.garment_type_id}` : null);
  const cancelTo = `/customers/${customer.customer_id}`;

  return (
    <div className="form">
      <div className="field">
        <label htmlFor="garment-type">Garment type</label>
        <select
          id="garment-type"
          value={chosen ? String(chosen.garment_type_id) : ''}
          onChange={(event) => setSearchParams(event.target.value ? { type: event.target.value } : {}, { replace: true })}
        >
          <option value="">Choose a garment type</option>
          {types.map((type) => (
            <option key={type.garment_type_id} value={type.garment_type_id}>
              {type.type_name}
            </option>
          ))}
        </select>
      </div>

      {!chosen ? (
        <div className="form-actions">
          <Link className="button button-secondary" to={cancelTo}>
            Cancel
          </Link>
        </div>
      ) : fields.error ? (
        <ErrorMessage error={fields.error} onRetry={fields.reload} />
      ) : !fields.data ? (
        <Loading />
      ) : (
        // A new type starts an empty form.
        <MeasurementsForm key={chosen.garment_type_id} customer={customer} type={fields.data} cancelTo={cancelTo} />
      )}
    </div>
  );
}

// One row per measurement of the type: the value and its own unit
// (inches unless changed). Filled in any order; empty rows are skipped.
function MeasurementsForm({ customer, type, cancelTo }) {
  const navigate = useNavigate();
  const measurements = type.measurements;
  const [values, setValues] = useState({});
  const [units, setUnits] = useState({});
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  // Set straight away, so a second click can't send a second request.
  const busy = useRef(false);

  async function save(event) {
    event.preventDefault();
    if (busy.current) return;

    const found = {};
    for (const m of measurements) {
      const problem = checkValue(values[m.garment_measurement_id] ?? '', m.measurement_name);
      if (problem) found[m.garment_measurement_id] = problem;
    }
    const filled = measurements.filter((m) => (values[m.garment_measurement_id] ?? '').trim());
    setErrors(found);
    setSaveError(null);
    if (Object.keys(found).length > 0) return;
    if (filled.length === 0) {
      setSaveError(new Error(NOTHING_ENTERED));
      return;
    }

    busy.current = true;
    setSaving(true);
    try {
      await api(`/customers/${customer.customer_id}/measurements`, {
        method: 'POST',
        body: {
          garment_type_id: type.garment_type_id,
          values: filled.map((m) => ({
            garment_measurement_id: m.garment_measurement_id,
            value: Number(values[m.garment_measurement_id].trim()),
            unit: units[m.garment_measurement_id] ?? 'in',
          })),
        },
      });
      navigate(`/customers/${customer.customer_id}`, { state: { measured: type.type_name } });
    } catch (error) {
      setSaveError(error);
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate>
      <fieldset className="group">
        <legend>{type.type_name} measurements</legend>
        <p className="field-hint">Fill in the ones you have taken, in any order. Empty ones are skipped.</p>
        {measurements.length === 0 && <p className="muted">This garment type has no measurements yet.</p>}
        {measurements.map((m) => {
          const key = m.garment_measurement_id;
          const inputId = `measurement-${key}`;
          const error = errors[key];
          return (
            <div key={key} className={error ? 'measure-row field-invalid' : 'measure-row'}>
              <label htmlFor={inputId}>{m.measurement_name}</label>
              <div className="measure-input">
                <input
                  id={inputId}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={7}
                  value={values[key] ?? ''}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${inputId}-error` : undefined}
                  onChange={(event) => setValues({ ...values, [key]: event.target.value })}
                />
                <select
                  aria-label={`${m.measurement_name} unit`}
                  value={units[key] ?? 'in'}
                  onChange={(event) => setUnits({ ...units, [key]: event.target.value })}
                >
                  <option value="in">inches</option>
                  <option value="cm">cm</option>
                </select>
              </div>
              {error && (
                <p className="field-error" id={`${inputId}-error`}>
                  {error}
                </p>
              )}
            </div>
          );
        })}
      </fieldset>

      {saveError && <ErrorMessage error={saveError} />}

      <div className="form-actions">
        <button type="submit" className="button" disabled={saving || measurements.length === 0}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <Link className="button button-secondary" to={cancelTo}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
