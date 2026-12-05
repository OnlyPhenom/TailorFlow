// Workers: searching the list (US-5.2) and adding a worker (US-5.1). A
// worker's details and editing come in US-5.3.

import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';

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

const AVAILABILITY = [
  ['', 'Anyone'],
  ['true', 'Available'],
  ['false', 'Unavailable'],
];

const PHONE_FORMAT = 'Phone must be 11 digits starting with 03, like 0321-4567890.';

const garments = (count) =>
  count === 0 ? 'No current garments' : `Working on ${count} garment${count === 1 ? '' : 's'}`;

// Only the parts that are filled in, so an empty search keeps a clean address.
const filled = (params) => Object.fromEntries(Object.entries(params).filter(([, value]) => value));

// ---- Search ----------------------------------------------------------------

// The search and filters are kept in the address (?q=&role=&available=), so
// Back returns to the same results and a search can be bookmarked, as for
// customers.
export function WorkersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const searched = searchParams.get('q') ?? '';
  const role = searchParams.get('role') ?? '';
  const available = searchParams.get('available') ?? '';
  const [typed, setTyped] = useState(searched);
  // Back and Forward change the address; the box follows it.
  useEffect(() => setTyped(searched), [searched]);
  const params = new URLSearchParams(filled({ q: searched, role, available })).toString();
  const result = useApi(params ? `/workers?${params}` : '/workers');
  // Set by the add form, so the tailor sees the worker was saved.
  const added = useLocation().state?.added;

  // A filter applies as soon as it is chosen, with whatever is in the box.
  const show = (changes) => setSearchParams(filled({ q: typed.trim(), role, available, ...changes }));

  function submit(event) {
    event.preventDefault();
    show({});
  }

  const filtering = Boolean(searched || role || available);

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
      <form className="search" role="search" onSubmit={submit}>
        <label htmlFor="worker-search">Name or phone number</label>
        <div className="search-row">
          <input
            id="worker-search"
            type="search"
            autoComplete="off"
            maxLength={100}
            placeholder="For example Rashid or 0300"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <button type="submit" className="button">
            Search
          </button>
        </div>
        <div className="filters">
          <div className="filter">
            <label htmlFor="worker-role">Role</label>
            <select id="worker-role" value={role} onChange={(event) => show({ role: event.target.value })}>
              <option value="">Any role</option>
              {ROLES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="filter">
            <label htmlFor="worker-available">Availability</label>
            <select
              id="worker-available"
              value={available}
              onChange={(event) => show({ available: event.target.value })}
            >
              {AVAILABILITY.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </form>
      <Loaded
        result={result}
        isEmpty={(rows) => rows.length === 0}
        empty={filtering ? <NoMatch searched={searched} /> : <NoWorkers />}
      >
        {(rows) => <Results rows={rows} filtering={filtering} />}
      </Loaded>
    </>
  );
}

function NoWorkers() {
  return (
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
  );
}

function NoMatch({ searched }) {
  return (
    <EmptyState
      title="No worker found"
      action={
        <Link className="button button-secondary" to="/workers">
          Show every worker
        </Link>
      }
    >
      {searched ? <>Nothing matches &ldquo;{searched}&rdquo; with these filters.</> : 'Nobody matches these filters.'}
    </EmptyState>
  );
}

function Results({ rows, filtering }) {
  const count = `${rows.length} worker${rows.length === 1 ? '' : 's'}`;
  return (
    <>
      <p className="result-count" role="status">
        {filtering ? `${count} found` : count}
      </p>
      <ul className="results" aria-label="Workers">
        {rows.map((worker) => (
          <li key={worker.worker_id} className="result result-main">
            <span className="result-name">{worker.name}</span>
            <span>{formatPhone(worker.phone)}</span>
            <span className="muted">{roleLabel(worker.role)}</span>
            <span>{garments(worker.current_garments)}</span>
            {!worker.available && <span className="badge">Unavailable</span>}
          </li>
        ))}
      </ul>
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
