// Measurements: recording a customer's measurements for one garment type
// (US-4.1), updating them (US-4.2, the same form, filled in with the latest
// values), and the history of one measurement (US-4.2).

import { useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { api } from '../api.js';
import { EmptyState, ErrorMessage, Loading } from '../components/States.jsx';
import { formatDate } from '../format.js';
import { useApi } from '../useApi.js';
import { CustomerNotFound } from './customers.jsx';

const NOTHING_ENTERED = 'Enter at least one measurement before saving.';
const NOTHING_CHANGED = 'Nothing has changed. Change a value before saving.';

const UNIT_NAMES = { in: 'in', cm: 'cm' };
export const showValue = (value, unit) => `${value} ${UNIT_NAMES[unit] ?? unit}`;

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
//
// Updating (US-4.2): rows the customer already has a value for start with
// the latest value and unit, and say when it was recorded. Only the values
// that changed are sent, each saved as a new row dated today; the old rows
// stay as history (decision D4).
function MeasurementsForm({ customer, type, cancelTo }) {
  const navigate = useNavigate();
  const measurements = type.measurements;
  // The latest value of each of this type's measurements, by id.
  const latest = new Map(
    (customer.measurements.find((group) => group.garment_type_id === type.garment_type_id)?.values ?? []).map(
      (value) => [value.garment_measurement_id, value],
    ),
  );
  const [values, setValues] = useState(() =>
    Object.fromEntries([...latest].map(([key, last]) => [key, String(last.value)])),
  );
  const [units, setUnits] = useState(() => Object.fromEntries([...latest].map(([key, last]) => [key, last.unit])));
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  // Set straight away, so a second click can't send a second request.
  const busy = useRef(false);

  async function save(event) {
    event.preventDefault();
    if (busy.current) return;

    const typed = (m) => (values[m.garment_measurement_id] ?? '').trim();
    const unitOf = (m) => units[m.garment_measurement_id] ?? 'in';
    const found = {};
    for (const m of measurements) {
      const last = latest.get(m.garment_measurement_id);
      // A recorded value can't be taken away, only replaced (decision D4).
      const problem =
        last && !typed(m)
          ? `${m.measurement_name} can't be left empty: it is ${showValue(last.value, last.unit)}. Type the new value, or put it back.`
          : checkValue(typed(m), m.measurement_name);
      if (problem) found[m.garment_measurement_id] = problem;
    }
    const filled = measurements.filter((m) => typed(m));
    const changed = filled.filter((m) => {
      const last = latest.get(m.garment_measurement_id);
      return !last || Number(typed(m)) !== last.value || unitOf(m) !== last.unit;
    });
    setErrors(found);
    setSaveError(null);
    if (Object.keys(found).length > 0) return;
    if (filled.length === 0) {
      setSaveError(new Error(NOTHING_ENTERED));
      return;
    }
    if (changed.length === 0) {
      setSaveError(new Error(NOTHING_CHANGED));
      return;
    }

    busy.current = true;
    setSaving(true);
    try {
      await api(`/customers/${customer.customer_id}/measurements`, {
        method: 'POST',
        body: {
          garment_type_id: type.garment_type_id,
          values: changed.map((m) => ({
            garment_measurement_id: m.garment_measurement_id,
            value: Number(typed(m)),
            unit: unitOf(m),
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
        <legend>
          {latest.size > 0 ? 'Update ' : ''}
          {type.type_name} measurements
        </legend>
        <p className="field-hint">
          {latest.size > 0
            ? 'The latest values are filled in. Change the ones that changed; the old values are kept.'
            : 'Fill in the ones you have taken, in any order. Empty ones are skipped.'}
        </p>
        {measurements.length === 0 && <p className="muted">This garment type has no measurements yet.</p>}
        {measurements.map((m) => {
          const key = m.garment_measurement_id;
          const inputId = `measurement-${key}`;
          const error = errors[key];
          const last = latest.get(key);
          const describedBy = [last && `${inputId}-last`, error && `${inputId}-error`].filter(Boolean).join(' ');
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
                  aria-describedby={describedBy || undefined}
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
              {last && (
                <p className="measure-last" id={`${inputId}-last`}>
                  {showValue(last.value, last.unit)} on {formatDate(last.date_recorded)} ·{' '}
                  <Link to={`/customers/${customer.customer_id}/measurements/${key}`}>History</Link>
                </p>
              )}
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

// ---- History of one measurement (US-4.2) -----------------------------------

// Every value recorded for one measurement, newest first. The first is
// the latest, the one the profile shows.
export function MeasurementHistoryPage() {
  const { id, measurementId } = useParams();
  const { data, error, reload } = useApi(
    `/customers/${encodeURIComponent(id)}/measurements/${encodeURIComponent(measurementId)}`,
  );

  if (error?.status === 404 && error.message === 'Customer not found.') return <CustomerNotFound id={id} />;
  if (error?.status === 404) {
    return (
      <>
        <h1>Measurement not found</h1>
        <EmptyState
          title={`There is no measurement ${measurementId}.`}
          action={
            <Link className="button" to={`/customers/${encodeURIComponent(id)}`}>
              Back to the customer
            </Link>
          }
        />
      </>
    );
  }
  if (error) return <ErrorMessage error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const updateTo = `/customers/${data.customer_id}/measurements/new?type=${data.garment_type_id}`;
  return (
    <>
      <div className="page-header">
        <h1>
          {data.type_name} {data.measurement_name.toLowerCase()} history
        </h1>
        <div className="actions">
          <Link className="button" to={updateTo}>
            Update {data.type_name} measurements
          </Link>
        </div>
      </div>
      <p className="lead">
        For <Link to={`/customers/${data.customer_id}`}>{data.customer_name}</Link>
      </p>
      {data.values.length === 0 ? (
        <EmptyState title={`No ${data.measurement_name.toLowerCase()} recorded yet`} />
      ) : (
        <ol className="results" aria-label="Recorded values, newest first">
          {data.values.map((value, index) => (
            <li key={value.measurement_id} className="result">
              <div className="result-main">
                <span className="result-name">{showValue(value.value, value.unit)}</span>
                {index === 0 && <span className="badge">Latest</span>}
              </div>
              <p className="result-note">Recorded {formatDate(value.date_recorded)}</p>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
