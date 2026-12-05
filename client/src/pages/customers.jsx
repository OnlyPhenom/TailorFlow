// Customers: search (US-2.2), registering a customer (US-2.1), a
// customer's profile (US-2.3) and editing a customer (US-2.4). Recording
// measurements (US-4.1) is in measurements.jsx.

import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';

import { api } from '../api.js';
import { EmptyState, ErrorMessage, Loaded, Loading } from '../components/States.jsx';
import { formatDate, formatMoney, formatPhone, isPhone } from '../format.js';
import { useApi } from '../useApi.js';

const PHONE_FORMAT = 'Phone must be 11 digits starting with 03, like 0321-4567890.';

// The same rule the API uses: digits, spaces and dashes search phones.
const looksLikePhone = (text) => /^[\d\s-]+$/.test(text) && /\d/.test(text);

const orders = (count) => `${count} order${count === 1 ? '' : 's'}`;

// ---- Search ----------------------------------------------------------------

// The search is kept in the address (?q=...), so Back returns to the same
// results and a search can be bookmarked.
export function CustomersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const searched = searchParams.get('q') ?? '';
  const [typed, setTyped] = useState(searched);
  // Back and Forward change the address; the box follows it.
  useEffect(() => setTyped(searched), [searched]);
  const result = useApi(`/customers?q=${encodeURIComponent(searched)}`);

  function submit(event) {
    event.preventDefault();
    const q = typed.trim();
    setSearchParams(q ? { q } : {});
  }

  return (
    <>
      <div className="page-header">
        <h1>Customers</h1>
        <Link className="button" to="/customers/new">
          + Register customer
        </Link>
      </div>
      <form className="search" role="search" onSubmit={submit}>
        <label htmlFor="customer-search">Phone number or name</label>
        <div className="search-row">
          <input
            id="customer-search"
            type="search"
            autoComplete="off"
            maxLength={100}
            placeholder="For example 0321 or Bilal"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <button type="submit" className="button">
            Search
          </button>
        </div>
      </form>
      <Loaded result={result} isEmpty={(rows) => rows.length === 0} empty={<NoMatch searched={searched} />}>
        {(rows) => <Results rows={rows} searched={searched} />}
      </Loaded>
    </>
  );
}

function NoMatch({ searched }) {
  if (!searched) {
    return (
      <EmptyState
        title="No customers yet"
        action={
          <Link className="button" to="/customers/new">
            + Register new customer
          </Link>
        }
      />
    );
  }
  const field = looksLikePhone(searched) ? 'phone' : 'name';
  // Search allows spaces in a phone, but the register form takes only
  // 03214567890 or 0321-4567890, so the spaces are left out.
  const value = field === 'phone' ? searched.replace(/\s+/g, '') : searched;
  return (
    <EmptyState
      title="No customer found"
      action={
        <Link className="button" to={`/customers/new?${new URLSearchParams({ [field]: value })}`}>
          + Register new customer
        </Link>
      }
    >
      Nothing matches &ldquo;{searched}&rdquo;.
    </EmptyState>
  );
}

function Results({ rows, searched }) {
  const people = rows.reduce((n, row) => n + 1 + row.family.length, 0);
  return (
    <>
      <p className="result-count" role="status">
        {searched ? `${people} found for “${searched}”` : `${people} customers`}
      </p>
      <ul className="results">
        {rows.map((row) => (
          <li key={row.customer_id} className="result">
            <div className="result-main">
              <Link className="result-name" to={`/customers/${row.customer_id}`}>
                {row.name}
              </Link>
              <span>{formatPhone(row.phone)}</span>
              <span className="muted">{orders(row.order_count)}</span>
            </div>
            {row.main_account_id && (
              <p className="result-note">
                Family member of <Link to={`/customers/${row.main_account_id}`}>{row.main_account_name}</Link>
              </p>
            )}
            {row.family.length > 0 && (
              <ul className="family" aria-label={`Family members of ${row.name}`}>
                {row.family.map((member) => (
                  <li key={member.customer_id}>
                    <Link to={`/customers/${member.customer_id}`}>{member.name}</Link>
                    <span className="muted">{orders(member.order_count)}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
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

// The reply when the phone is taken: a link to that customer and, when
// registering, the option to add the new person to their family instead.
function DuplicatePhone({ error, editing }) {
  const { customer_id: id, customer_name: name } = error.data;
  return (
    <div className="state state-error" role="alert">
      <p className="state-text">{error.message}</p>
      <p className="state-text">
        It belongs to <Link to={`/customers/${id}`}>{name}</Link>.
        {!editing && (
          <>
            {' '}
            If the new person is part of that family,{' '}
            <Link to={`/customers/new?main=${id}`}>add them as a family member of {name}</Link> instead.
          </>
        )}
      </p>
    </div>
  );
}

export function RegisterCustomerPage() {
  const [searchParams] = useSearchParams();
  const mainId = searchParams.get('main');
  const main = useApi(mainId ? `/customers/${encodeURIComponent(mainId)}` : null);

  // From a search with no match, the form starts with what was typed.
  if (!mainId) return <RegisterForm initial={{ name: searchParams.get('name') ?? '', phone: searchParams.get('phone') ?? '' }} />;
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

export function CustomerNotFound({ id }) {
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

// US-2.4: the same form, filled in with the customer's details.
export function EditCustomerPage() {
  const { id } = useParams();
  const { data, error, reload } = useApi(`/customers/${encodeURIComponent(id)}`);

  if (error?.status === 404) return <CustomerNotFound id={id} />;
  if (error) return <ErrorMessage error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  // Loading the latest details starts the form again with them.
  return <RegisterForm key={`${data.name}|${data.phone}|${data.address}`} customer={data} onReload={reload} />;
}

// The reply when someone else saved a change after this form was opened.
function ChangedMeanwhile({ error, onReload }) {
  return (
    <div className="state state-error" role="alert">
      <p className="state-text">{error.message}</p>
      <button type="button" className="button" onClick={onReload}>
        Load the latest details
      </button>
    </div>
  );
}

// Registers a customer, adds a family member to `main`, or edits `customer`.
function RegisterForm({ main, customer, initial = {}, onReload }) {
  const navigate = useNavigate();
  const isFamilyMember = Boolean(main) || Boolean(customer?.main_account_id);
  const [fields, setFields] = useState(
    customer
      ? {
          name: customer.name,
          phone: isFamilyMember ? '' : formatPhone(customer.phone),
          address: isFamilyMember ? '' : customer.address,
        }
      : { name: initial.name ?? '', phone: initial.phone ?? '', address: '' },
  );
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

    const found = check(fields, isFamilyMember);
    setErrors(found);
    setSaveError(null);
    if (Object.keys(found).length > 0) return;

    busy.current = true;
    setSaving(true);
    try {
      const details = isFamilyMember
        ? { name: fields.name }
        : { name: fields.name, phone: fields.phone, address: fields.address };
      const saved = customer
        ? await api(`/customers/${customer.customer_id}`, {
            method: 'PUT',
            // What the form started with, so the API can refuse the edit
            // if someone else changed the customer in the meantime.
            body: {
              ...details,
              original: isFamilyMember
                ? { name: customer.name }
                : { name: customer.name, phone: customer.phone, address: customer.address },
            },
          })
        : await api('/customers', { method: 'POST', body: main ? { main_account_id: main.customer_id, ...details } : details });
      navigate(`/customers/${saved.customer_id}`);
    } catch (error) {
      setSaveError(error);
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <h1>{customer ? `Edit ${customer.name}` : main ? 'Add a family member' : 'Register customer'}</h1>
      {customer?.main_account_id && (
        <p className="lead">
          Family member of <Link to={`/customers/${customer.main_account_id}`}>{customer.main_account_name}</Link>. They
          use {customer.main_account_name}&apos;s phone and address, which are edited on{' '}
          {customer.main_account_name}&apos;s profile.
        </p>
      )}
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
        {!isFamilyMember && (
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

        {saveError?.data?.changed ? (
          <ChangedMeanwhile error={saveError} onReload={onReload} />
        ) : saveError?.data?.customer_id ? (
          <DuplicatePhone error={saveError} editing={Boolean(customer)} />
        ) : (
          saveError && <ErrorMessage error={saveError} />
        )}

        <div className="form-actions">
          <button type="submit" className="button" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <Link
            className="button button-secondary"
            to={customer ? `/customers/${customer.customer_id}` : main ? `/customers/${main.customer_id}` : '/customers'}
          >
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}

// ---- Profile ---------------------------------------------------------------

const STATUS = {
  booked: 'Booked',
  cutting: 'Cutting',
  stitching: 'Stitching',
  ready: 'Ready',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};
const PAYMENT = { unpaid: 'Unpaid', advance: 'Advance paid', paid: 'Paid' };
const UNIT = { in: 'in', cm: 'cm' };

// Everything about one customer: details, family, orders and latest
// measurements (US-2.3). The hub for editing, measuring and new orders.
export function CustomerProfilePage() {
  const { id } = useParams();
  const result = useApi(`/customers/${encodeURIComponent(id)}`);
  const { data, error, reload } = result;
  // Set by Record measurements after saving (US-4.1), and by New order
  // after booking (US-6.1).
  const { measured, booked } = useLocation().state ?? {};

  if (error?.status === 404) return <CustomerNotFound id={id} />;
  if (error) return <ErrorMessage error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const isMain = !data.main_account_id;
  return (
    <>
      <div className="page-header">
        <h1>{data.name}</h1>
        <div className="actions">
          <Link className="button button-secondary" to={`/customers/${data.customer_id}/edit`}>
            Edit
          </Link>
          <Link className="button button-secondary" to={`/customers/${data.customer_id}/measurements/new`}>
            Record measurements
          </Link>
          <Link className="button" to={`/orders/new?customer=${data.customer_id}`}>
            New order
          </Link>
        </div>
      </div>
      {measured && (
        <p className="notice" role="status">
          {measured} measurements saved.
        </p>
      )}
      {booked && (
        <p className="notice" role="status">
          Order {booked} booked.
        </p>
      )}
      {!isMain && (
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
      {isMain && <Family customer={data} />}
      <Orders orders={data.orders} />
      <Measurements customerId={data.customer_id} groups={data.measurements} />
    </>
  );
}

function Section({ title, action, children }) {
  const headingId = `section-${title.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <section className="section" aria-labelledby={headingId}>
      <div className="section-header">
        <h2 id={headingId}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Family({ customer }) {
  return (
    <Section
      title="Family members"
      action={
        <Link className="button button-small" to={`/customers/new?main=${customer.customer_id}`}>
          + Add family member
        </Link>
      }
    >
      {customer.family.length === 0 ? (
        <p className="muted">No family members yet.</p>
      ) : (
        <ul className="results">
          {customer.family.map((member) => (
            <li key={member.customer_id} className="result result-main">
              <Link className="result-name" to={`/customers/${member.customer_id}`}>
                {member.name}
              </Link>
              <span className="muted">{orders(member.order_count)}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Orders({ orders: list }) {
  return (
    <Section title="Orders">
      {list.length === 0 ? (
        <p className="muted">No orders yet.</p>
      ) : (
        <ul className="results">
          {list.map((order) => (
            <li key={order.order_id} className="result">
              <div className="result-main">
                <span className="result-name">
                  Order {order.order_id}
                  {order.order_type === 'alteration' && ' (alteration)'}
                </span>
                <span className={`badge badge-${order.status}`}>{STATUS[order.status] ?? order.status}</span>
              </div>
              <p className="result-note">
                Delivery {formatDate(order.delivery_date)} · {PAYMENT[order.payment_status] ?? order.payment_status},{' '}
                {formatMoney(order.total_price)} · Booked {formatDate(order.order_date)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

// Each type links to updating it, and each measurement to its history (US-4.2).
function Measurements({ customerId, groups }) {
  return (
    <Section title="Latest measurements">
      {groups.length === 0 ? (
        <p className="muted">No measurements yet.</p>
      ) : (
        groups.map((group) => (
          <div key={group.garment_type_id} className="result measure-group">
            <div className="measure-group-header">
              <h3>
                {group.type_name} <span className="muted">· {formatDate(group.date_recorded)}</span>
              </h3>
              <Link
                className="button button-small button-secondary"
                to={`/customers/${customerId}/measurements/new?type=${group.garment_type_id}`}
                aria-label={`Update ${group.type_name} measurements`}
              >
                Update
              </Link>
            </div>
            <dl className="measure-values" aria-label={`${group.type_name} measurements`}>
              {group.values.map((value) => (
                <div key={value.garment_measurement_id}>
                  <dt>
                    <Link
                      to={`/customers/${customerId}/measurements/${value.garment_measurement_id}`}
                      aria-label={`${value.measurement_name} history`}
                    >
                      {value.measurement_name}
                    </Link>
                  </dt>
                  <dd>
                    {value.value} {UNIT[value.unit] ?? value.unit}
                    {value.date_recorded !== group.date_recorded && (
                      <span className="muted"> ({formatDate(value.date_recorded)})</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))
      )}
    </Section>
  );
}
