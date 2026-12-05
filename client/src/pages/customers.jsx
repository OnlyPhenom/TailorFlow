// Customers: the list (search comes in US-2.2), registering a customer
// (US-2.1) and a customer's profile (filled in further by US-2.3).

import { useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { api } from '../api.js';
import { EmptyState, ErrorMessage, Loading } from '../components/States.jsx';
import { formatDate, formatPhone, isPhone } from '../format.js';
import { useApi } from '../useApi.js';

const PHONE_FORMAT = 'Phone must be 11 digits starting with 03, like 0321-4567890.';

export function CustomersPage() {
  return (
    <>
      <div className="page-header">
        <h1>Customers</h1>
        <Link className="button" to="/customers/new">
          + Register customer
        </Link>
      </div>
      <EmptyState title="Search is coming soon">
        For now, register a new customer with the button above.
      </EmptyState>
    </>
  );
}

// ---- Register ------------------------------------------------------------

// The checks the API makes too, done here first so the tailor sees every
// problem at once, next to its field.
function check(fields, isFamilyMember) {
  const errors = {};
  if (!fields.name.trim()) errors.name = 'Name is required.';
  if (isFamilyMember) return errors;
  if (!fields.phone.trim()) errors.phone = 'Phone is required.';
  else if (!isPhone(fields.phone)) errors.phone = PHONE_FORMAT;
  if (!fields.address.trim()) errors.address = 'Address is required.';
  return errors;
}

function Field({ id, label, error, hint, children }) {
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

// The reply when the phone is taken: a link to that customer, and the
// option to add the new person to their family instead.
function DuplicatePhone({ error }) {
  const { customer_id: id, customer_name: name } = error.data;
  return (
    <div className="state state-error" role="alert">
      <p className="state-text">{error.message}</p>
      <p className="state-text">
        It belongs to <Link to={`/customers/${id}`}>{name}</Link>. If the new person is part of that family,{' '}
        <Link to={`/customers/new?main=${id}`}>add them as a family member of {name}</Link> instead.
      </p>
    </div>
  );
}

export function RegisterCustomerPage() {
  const [searchParams] = useSearchParams();
  const mainId = searchParams.get('main');
  const main = useApi(mainId ? `/customers/${encodeURIComponent(mainId)}` : null);

  if (!mainId) return <RegisterForm />;
  if (main.loading && !main.data) return <Loading />;
  if (main.error) return <ErrorMessage error={main.error} onRetry={main.reload} />;

  // Family members are added to the main account, never to another family member.
  if (main.data.main_account_id) {
    return (
      <>
        <h1>Add a family member</h1>
        <ErrorMessage
          error={`${main.data.name} is a family member of ${main.data.main_account_name}. Family members are added to the main account.`}
        />
        <p>
          <Link className="button" to={`/customers/new?main=${main.data.main_account_id}`}>
            Add to {main.data.main_account_name}&apos;s family
          </Link>
        </p>
      </>
    );
  }
  return <RegisterForm main={main.data} />;
}

function RegisterForm({ main }) {
  const navigate = useNavigate();
  const [fields, setFields] = useState({ name: '', phone: '', address: '' });
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  // Set straight away, so a second click can't send a second request
  // before the button has turned grey.
  const busy = useRef(false);

  const change = (event) => setFields({ ...fields, [event.target.name]: event.target.value });

  async function save(event) {
    event.preventDefault();
    if (busy.current) return;

    const found = check(fields, Boolean(main));
    setErrors(found);
    setSaveError(null);
    if (Object.keys(found).length > 0) return;

    busy.current = true;
    setSaving(true);
    try {
      const body = main
        ? { main_account_id: main.customer_id, name: fields.name }
        : { name: fields.name, phone: fields.phone, address: fields.address };
      const created = await api('/customers', { method: 'POST', body });
      navigate(`/customers/${created.customer_id}`);
    } catch (error) {
      setSaveError(error);
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <h1>{main ? 'Add a family member' : 'Register customer'}</h1>
      {main && (
        <p className="lead">
          Family member of <Link to={`/customers/${main.customer_id}`}>{main.name}</Link>. They use{' '}
          {main.name}&apos;s phone ({formatPhone(main.phone)}) and address.
        </p>
      )}
      <form className="form" onSubmit={save} noValidate>
        <Field id="name" label="Name" error={errors.name}>
          {(props) => (
            <input {...props} name="name" autoComplete="off" maxLength={100} value={fields.name} onChange={change} />
          )}
        </Field>
        {!main && (
          <>
            <Field id="phone" label="Phone" error={errors.phone} hint="For example 0321-4567890">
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
            <Field id="address" label="Address" error={errors.address}>
              {(props) => (
                <textarea {...props} name="address" rows={3} maxLength={255} value={fields.address} onChange={change} />
              )}
            </Field>
          </>
        )}

        {saveError?.data?.customer_id ? <DuplicatePhone error={saveError} /> : saveError && <ErrorMessage error={saveError} />}

        <div className="form-actions">
          <button type="submit" className="button" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <Link className="button button-secondary" to={main ? `/customers/${main.customer_id}` : '/customers'}>
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}

// ---- Profile ---------------------------------------------------------------

export function CustomerProfilePage() {
  const { id } = useParams();
  const result = useApi(`/customers/${encodeURIComponent(id)}`);
  const { data, error, reload } = result;

  if (error?.status === 404) {
    return (
      <>
        <h1>Customer not found</h1>
        <EmptyState
          title={`There is no customer ${id}.`}
          action={
            <Link className="button" to="/customers">
              Go to Customers
            </Link>
          }
        />
      </>
    );
  }
  if (error) return <ErrorMessage error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  return (
    <>
      <div className="page-header">
        <h1>{data.name}</h1>
        {!data.main_account_id && (
          <Link className="button" to={`/customers/new?main=${data.customer_id}`}>
            + Add family member
          </Link>
        )}
      </div>
      {data.main_account_id && (
        <p className="lead">
          Family member of <Link to={`/customers/${data.main_account_id}`}>{data.main_account_name}</Link>. The phone
          and address are {data.main_account_name}&apos;s.
        </p>
      )}
      <dl className="details">
        <div>
          <dt>Phone</dt>
          <dd>{formatPhone(data.phone)}</dd>
        </div>
        <div>
          <dt>Address</dt>
          <dd>{data.address}</dd>
        </div>
        <div>
          <dt>Registered</dt>
          <dd>{formatDate(data.date_registered)}</dd>
        </div>
      </dl>
    </>
  );
}
