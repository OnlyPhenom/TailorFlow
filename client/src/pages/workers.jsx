// Workers: the list and adding a worker (US-5.1). Search and filters come
// in US-5.2, and a worker's details and editing in US-5.3.

import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { api } from '../api.js';
import { EmptyState, ErrorMessage, Loaded } from '../components/States.jsx';
import { formatPhone, isPhone } from '../format.js';
import { useApi } from '../useApi.js';

const ROLES = [
  ['cutter', 'Cutter'],
  ['stitcher', 'Stitcher'],
  ['embroiderer', 'Embroiderer'],
  ['finisher', 'Finisher'],
];
const roleLabel = (role) => ROLES.find(([value]) => value === role)?.[1] ?? role;

const PHONE_FORMAT = 'Phone must be 11 digits starting with 03, like 0321-4567890.';

// ---- List ------------------------------------------------------------------

export function WorkersPage() {
  const result = useApi('/workers');
  // Set by the add form, so the tailor sees the worker was saved.
  const added = useLocation().state?.added;
  return (
    <>
      <div className="page-header">
        <h1>Workers</h1>
        <Link className="button" to="/workers/new">
          + Add worker
        </Link>
      </div>
      {added && (
        <p className="notice" role="status">
          {added} was added.
        </p>
      )}
      <Loaded
        result={result}
        isEmpty={(rows) => rows.length === 0}
        empty={
          <EmptyState
            title="No workers yet"
            action={
              <Link className="button" to="/workers/new">
                + Add worker
              </Link>
            }
          >
            Add the people you give garments to.
          </EmptyState>
        }
      >
        {(rows) => (
          <ul className="results" aria-label="All workers">
            {rows.map((worker) => (
              <li key={worker.worker_id} className="result result-main">
                <span className="result-name">{worker.name}</span>
                <span>{formatPhone(worker.phone)}</span>
                <span className="muted">{roleLabel(worker.role)}</span>
                {!worker.available && <span className="badge">Unavailable</span>}
              </li>
            ))}
          </ul>
        )}
      </Loaded>
    </>
  );
}

// ---- Add -------------------------------------------------------------------

// The checks the API makes too, done here first so the tailor sees every
// problem at once, next to its field.
function check(fields) {
  const errors = {};
  if (!fields.name.trim()) errors.name = 'Name is required.';
  if (!fields.phone.trim()) errors.phone = 'Phone is required.';
  else if (!isPhone(fields.phone)) errors.phone = PHONE_FORMAT;
  if (!fields.role) errors.role = 'Choose a role.';
  return errors;
}

// A label, the control, and its error underneath.
function Field({ id, label, hint, error, children }) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={error ? 'field field-invalid' : 'field'}>
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p className="field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export function AddWorkerPage() {
  const navigate = useNavigate();
  const [fields, setFields] = useState({ name: '', phone: '', role: '', available: true });
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  const change = (event) => setFields({ ...fields, [event.target.name]: event.target.value });

  async function save(event) {
    event.preventDefault();
    if (busy.current) return;

    const found = check(fields);
    setErrors(found);
    setSaveError(null);
    if (Object.keys(found).length > 0) return;

    busy.current = true;
    setSaving(true);
    try {
      await api('/workers', { method: 'POST', body: fields });
      navigate('/workers', { state: { added: fields.name.trim() } });
    } catch (error) {
      setSaveError(error);
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <h1>Add a worker</h1>
      <form className="form" onSubmit={save} noValidate>
        <Field id="name" label="Name" error={errors.name}>
          {(props) => <input {...props} name="name" autoComplete="off" maxLength={100} value={fields.name} onChange={change} />}
        </Field>
        <Field id="phone" label="Phone" hint="For example 0321-4567890" error={errors.phone}>
          {(props) => (
            <input
              {...props}
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              maxLength={12}
              value={fields.phone}
              onChange={change}
            />
          )}
        </Field>
        <Field id="role" label="Role" error={errors.role}>
          {(props) => (
            <select {...props} name="role" value={fields.role} onChange={change}>
              <option value="">Choose a role</option>
              {ROLES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="field field-check">
          <input
            id="available"
            type="checkbox"
            checked={fields.available}
            onChange={(event) => setFields({ ...fields, available: event.target.checked })}
          />
          <label htmlFor="available">Available for new work</label>
        </div>

        {saveError?.data?.worker_id ? (
          <div className="state state-error" role="alert">
            <p className="state-text">
              {saveError.message} It belongs to {saveError.data.worker_name}.
            </p>
          </div>
        ) : (
          saveError && <ErrorMessage error={saveError} />
        )}

        <div className="form-actions">
          <button type="submit" className="button" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <Link className="button button-secondary" to="/workers">
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
