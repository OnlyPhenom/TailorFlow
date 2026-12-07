// Orders: the list (US-6.3), upcoming deliveries (US-6.5), one order
// (US-6.4), booking a new order (US-6.1) and an alteration order (US-6.2).
//
// /orders                     open orders by delivery date; filters and a
//                             search by order number, phone or name
// /orders/upcoming            open orders due in the next 7 days, and
//                             overdue ones
// /orders/new                 find the customer by phone or name first
// /orders/<id>                everything about one order
// /orders/new?customer=<id>   the order form for that customer (the
//                             profile's New order button opens this)
// /orders/new?customer=<id>&original=<order id>
//                             the form for an alteration of that delivered
//                             order (its New alteration button opens this)

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { api } from '../api.js';
import { EmptyState, ErrorMessage, Loaded, Loading } from '../components/States.jsx';
import {
  formatDate,
  formatMoney,
  formatPhone,
  GARMENT_STATUS,
  ORDER_STATUS,
  PAYMENT_STATUS,
} from '../format.js';
import { useApi } from '../useApi.js';
import { CustomerNotFound } from './customers.jsx';
import { showValue } from './measurements.jsx';
import { roleLabel } from './workers.jsx';

const DATES_WRONG_WAY = 'The delivery date must be on or after the order date.';
const CHECK_FIELDS = 'Some details are missing or wrong. Each one is marked above.';

const PAYMENTS = Object.entries(PAYMENT_STATUS);

// Today on this computer, as 'YYYY-MM-DD'.
function today() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// The same rules the API uses, with the same messages.
function checkPrice(typed) {
  const value = typed.trim();
  if (!value) return 'Enter the price.';
  if (/^-(\d+\.?\d*|\.\d+)$/.test(value)) return "The price can't be negative.";
  if (!/^(\d+\.?\d*|\.\d+)$/.test(value)) return 'The price must be a number, like 4500.';
  const number = Number(value);
  if (number >= 100_000_000) return 'The price must be less than 100,000,000.';
  if (Math.round(number * 100) / 100 !== number) return 'The price can have at most 2 decimal places.';
  return null;
}

// ---- The list ------------------------------------------------------------

// The first choice of each filter is the default, and stays out of the address.
const STATUS_FILTER = [
  ['', 'Open orders'],
  ['all', 'All orders'],
  ...Object.entries(ORDER_STATUS),
];
const PAYMENT_FILTER = [['', 'Any payment'], ...Object.entries(PAYMENT_STATUS)];
const DUE_FILTER = [
  ['', 'Any delivery date'],
  ['today', 'Due today'],
  ['week', 'Due in the next 7 days'],
  ['overdue', 'Overdue'],
];

// Only the parts that are filled in, so the default list keeps a clean address.
const filled = (params) => Object.fromEntries(Object.entries(params).filter(([, value]) => value));
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// How far away the delivery is, for an open order.
function dueIn(order) {
  if (order.status === 'delivered' || order.status === 'cancelled') return null;
  const days = order.days_left;
  if (order.overdue) return `${plural(-days, 'day')} overdue`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}

// The search and filters are kept in the address (?q=&status=&payment=&due=),
// so Back returns to the same list and a search can be bookmarked, as for
// customers and workers. A filter applies as soon as it is chosen.
export function OrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const searched = searchParams.get('q') ?? '';
  const status = searchParams.get('status') ?? '';
  const payment = searchParams.get('payment') ?? '';
  const due = searchParams.get('due') ?? '';
  const [typed, setTyped] = useState(searched);
  // Back and Forward change the address; the box follows it.
  useEffect(() => setTyped(searched), [searched]);
  const params = new URLSearchParams(filled({ q: searched, status, payment, due })).toString();
  const result = useApi(params ? `/orders?${params}` : '/orders');

  const show = (changes) => setSearchParams(filled({ q: typed.trim(), status, payment, due, ...changes }));

  function submit(event) {
    event.preventDefault();
    show({});
  }

  const filtering = Boolean(params);
  const filters = [
    ['order-status', 'Status', status, 'status', STATUS_FILTER],
    ['order-payment', 'Payment', payment, 'payment', PAYMENT_FILTER],
    ['order-due', 'Delivery', due, 'due', DUE_FILTER],
  ];

  return (
    <>
      <div className="page-header">
        <h1>Orders</h1>
        <div className="actions">
          <Link className="button button-secondary" to="/orders/upcoming">
            Upcoming deliveries
          </Link>
          <Link className="button" to="/orders/new">
            + New order
          </Link>
        </div>
      </div>
      <form className="search" role="search" onSubmit={submit}>
        <label htmlFor="order-search">Order number, phone number or name</label>
        <div className="search-row">
          <input
            id="order-search"
            type="search"
            autoComplete="off"
            maxLength={100}
            placeholder="For example 12, 0321 or Bilal"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <button type="submit" className="button">
            Search
          </button>
        </div>
        <div className="filters">
          {filters.map(([htmlId, label, value, name, choices]) => (
            <div className="filter" key={name}>
              <label htmlFor={htmlId}>{label}</label>
              <select id={htmlId} value={value} onChange={(event) => show({ [name]: event.target.value })}>
                {choices.map(([choice, text]) => (
                  <option key={choice} value={choice}>
                    {text}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </form>
      <Loaded
        result={result}
        isEmpty={(rows) => rows.length === 0}
        empty={filtering ? <NoOrderFound searched={searched} /> : <NoOpenOrders />}
      >
        {(rows) => <OrderList rows={rows} filtering={filtering} />}
      </Loaded>
    </>
  );
}

function NoOpenOrders() {
  return (
    <EmptyState
      title="No open orders"
      action={
        <Link className="button" to="/orders/new">
          + New order
        </Link>
      }
    >
      Orders that are booked, being made or ready to collect are listed here.
    </EmptyState>
  );
}

function NoOrderFound({ searched }) {
  return (
    <EmptyState
      title="No order found"
      action={
        <Link className="button button-secondary" to="/orders">
          Show open orders
        </Link>
      }
    >
      {searched ? <>Nothing matches &ldquo;{searched}&rdquo; with these filters.</> : 'No order matches these filters.'}
    </EmptyState>
  );
}

function OrderList({ rows, filtering }) {
  const count = plural(rows.length, 'order');
  return (
    <>
      <p className="result-count" role="status">
        {filtering ? `${count} found` : `${plural(rows.length, 'open order')}, by delivery date`}
      </p>
      <ul className="results" aria-label="Orders">
        {rows.map((order) => (
          <OrderRow key={order.order_id} order={order} />
        ))}
      </ul>
    </>
  );
}

export function OrderRow({ order }) {
  const when = dueIn(order);
  return (
    <li className={order.overdue ? 'result order-row order-overdue' : 'result order-row'}>
      <div className="result-main">
        <Link className="result-name" to={`/orders/${order.order_id}`}>
          Order {order.order_id}
          {order.order_type === 'alteration' && ' (alteration)'}
        </Link>
        <span className={`badge badge-${order.status}`}>{ORDER_STATUS[order.status] ?? order.status}</span>
        {order.overdue && <span className="badge badge-overdue">Overdue</span>}
      </div>
      <p className="result-note">
        <Link to={`/customers/${order.customer_id}`}>{order.customer_name}</Link>
        {order.main_account_id && <> (family member of {order.main_account_name})</>} · {formatPhone(order.phone)}
      </p>
      <p className="result-note">
        Delivery {formatDate(order.delivery_date)}
        {when && (
          <>
            {' · '}
            <span className={order.overdue ? 'order-late' : undefined}>{when}</span>
          </>
        )}{' '}
        · {plural(order.number_of_garments, 'garment')} · {formatMoney(order.total_price)},{' '}
        {PAYMENT_STATUS[order.payment_status] ?? order.payment_status}
      </p>
    </li>
  );
}

// ---- Upcoming deliveries ---------------------------------------------------

// Open orders due in the next 7 days, and overdue ones (US-6.5), from
// vw_upcoming_orders. They are grouped as overdue, due today and the rest
// of the week, each soonest first, so what needs doing first is on top.
const UPCOMING_GROUPS = [
  ['upcoming-overdue', 'Overdue', (order) => order.overdue],
  ['upcoming-today', 'Due today', (order) => order.days_left === 0],
  ['upcoming-week', 'Due in the next 7 days', (order) => order.days_left > 0],
];

export function UpcomingPage() {
  const result = useApi('/orders/upcoming');
  return (
    <>
      <div className="page-header">
        <h1>Upcoming deliveries</h1>
      </div>
      <p className="lead">Open orders due in the next 7 days, and overdue ones, soonest first.</p>
      <Loaded result={result} isEmpty={(rows) => rows.length === 0} empty={<NothingDue />}>
        {(rows) => <UpcomingList rows={rows} />}
      </Loaded>
    </>
  );
}

function UpcomingList({ rows }) {
  const overdue = rows.filter((order) => order.overdue).length;
  return (
    <>
      <p className="result-count" role="status">
        {plural(rows.length, 'order')} to deliver{overdue > 0 && `, ${overdue} of them overdue`}
      </p>
      {UPCOMING_GROUPS.map(([id, title, inGroup]) => {
        const group = rows.filter(inGroup);
        if (group.length === 0) return null;
        return (
          <OrderSection key={id} id={id} title={`${title} (${group.length})`}>
            <ul className="results" aria-labelledby={id}>
              {group.map((order) => (
                <OrderRow key={order.order_id} order={order} />
              ))}
            </ul>
          </OrderSection>
        );
      })}
    </>
  );
}

function NothingDue() {
  return (
    <EmptyState
      title="Nothing due in the next 7 days"
      action={
        <Link className="button button-secondary" to="/orders">
          Go to Orders
        </Link>
      }
    >
      No open order is overdue or due in the next 7 days.
    </EmptyState>
  );
}

// ---- One order -------------------------------------------------------------

// Everything about one order (US-6.4): the customer, dates, price, payment,
// status, fabrics, each garment, and the original order or alterations.
// The API also says which actions the order allows (`actions`); each button
// is shown only when allowed. Change payment (US-6.6) is next to the
// payment; Mark as delivered (US-6.8), Edit date and price (US-6.9) and
// Cancel order (US-6.7) are below the details; and New alteration (US-6.2)
// is in the Alterations section.
export function OrderPage() {
  const { id } = useParams();
  const { data, error, reload } = useApi(`/orders/${encodeURIComponent(id)}`);
  // What was just changed, such as "Payment changed to Paid.".
  const [notice, setNotice] = useState(null);
  useEffect(() => setNotice(null), [id]);

  if (error?.status === 404) return <OrderNotFound id={id} />;
  if (error) return <ErrorMessage error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const when = dueIn(data);
  return (
    <>
      <div className="page-header">
        <h1>
          Order {data.order_id}
          {data.order_type === 'alteration' && ' (alteration)'}
        </h1>
        <div className="order-badges">
          <span className={`badge badge-${data.status}`}>{ORDER_STATUS[data.status] ?? data.status}</span>
          {data.overdue && <span className="badge badge-overdue">Overdue</span>}
        </div>
      </div>
      <p className="lead">
        For <Link to={`/customers/${data.customer_id}`}>{data.customer_name}</Link>
        {data.main_account_id && (
          <>
            {' '}
            (family member of <Link to={`/customers/${data.main_account_id}`}>{data.main_account_name}</Link>)
          </>
        )}
        {data.original_order_id && (
          <>
            {' · '}
            Alteration of <Link to={`/orders/${data.original_order_id}`}>Order {data.original_order_id}</Link>
          </>
        )}
      </p>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <dl className="details order-details">
        <div>
          <dt>Phone</dt>
          <dd>{formatPhone(data.phone)}</dd>
        </div>
        <div>
          <dt>Address</dt>
          <dd>{data.address}</dd>
        </div>
        <div>
          <dt>Booked</dt>
          <dd>{formatDate(data.order_date)}</dd>
        </div>
        <div>
          <dt>Delivery</dt>
          <dd>
            {formatDate(data.delivery_date)}
            {when && (
              <>
                {' · '}
                <span className={data.overdue ? 'order-late' : undefined}>{when}</span>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>Price</dt>
          <dd>{formatMoney(data.total_price)}</dd>
        </div>
        <div>
          <dt>Payment</dt>
          <dd>
            <PaymentField
              order={data}
              onSaved={(label) => {
                setNotice(`Payment changed to ${label}.`);
                reload();
              }}
            />
          </dd>
        </div>
      </dl>
      <OrderActions
        order={data}
        onDone={(message) => {
          setNotice(message);
          reload();
        }}
      />
      <OrderFabrics fabrics={data.fabrics} garments={data.garments} />
      <OrderGarments
        order={data}
        garments={data.garments}
        orderStatus={data.status}
        canAssign={Boolean(data.actions?.assign_workers?.allowed)}
        canChangeStatus={Boolean(data.actions?.change_garment_status?.allowed)}
        canRemove={Boolean(data.actions?.remove_garments?.allowed)}
        onChanged={(message) => {
          setNotice(message);
          reload();
        }}
      />
      <Alterations order={data} />
    </>
  );
}

// The payment, with Change payment when the order allows it (US-6.6): not
// for a delivered or cancelled order. The new payment is saved straight
// away, and the order is loaded again so what follows from it (such as
// whether it can be delivered) is up to date.
// What can be done to the whole order: Mark as delivered (US-6.8) once it's
// ready and paid, and Cancel order (US-6.7) while it's booked, each after
// asking first; and Edit date and price (US-6.9) while it's open, which
// opens a small form. Each is shown only while the API's actions allow it.
// While an open order can't be delivered yet, the API's reason says what's
// missing. If the page was out of date, the API's refusal is shown.
const ORDER_ACTIONS = {
  deliver: {
    button: 'Mark as delivered',
    buttonClass: 'button',
    status: 'delivered',
    question: (order) => `Deliver order ${order.order_id}?`,
    detail: (order) =>
      `${
        order.garments.length === 1
          ? 'Its garment is handed over'
          : `All ${order.garments.length} garments are handed over together`
      }, and the order can no longer be changed.`,
    yes: 'Yes, mark delivered',
    yesClass: 'button',
    no: 'Not yet',
    busy: 'Saving…',
    done: (order) => `Order ${order.order_id} delivered.`,
  },
  edit: {
    button: 'Edit date and price',
    buttonClass: 'button button-secondary',
  },
  cancel: {
    button: 'Cancel order',
    buttonClass: 'button button-secondary button-danger-outline',
    status: 'cancelled',
    question: (order) => `Cancel order ${order.order_id}?`,
    detail: () => 'A cancelled order can no longer be changed.',
    yes: 'Yes, cancel order',
    yesClass: 'button button-danger',
    no: 'Keep order',
    busy: 'Cancelling…',
    done: (order) => `Order ${order.order_id} cancelled.`,
  },
};

function OrderActions({ order, onDone }) {
  // The action being asked about: 'deliver', 'cancel' or null.
  const [asking, setAsking] = useState(null);
  const [error, setError] = useState(null);
  // While saving, both buttons are disabled, so a second click sends nothing.
  const [saving, setSaving] = useState(false);

  const open = order.status !== 'delivered' && order.status !== 'cancelled';
  const offered = Object.keys(ORDER_ACTIONS).filter((name) => order.actions?.[name]?.allowed);
  const notYet = open && order.actions?.deliver && !order.actions.deliver.allowed ? order.actions.deliver.reason : null;

  if (!asking || !offered.includes(asking)) {
    if (offered.length === 0 && !notYet) return null;
    return (
      <div className="order-actions">
        {notYet && <p className="order-actions-note">{notYet}</p>}
        {offered.length > 0 && (
          <div className="form-actions">
            {offered.map((name) => (
              <button
                key={name}
                type="button"
                className={ORDER_ACTIONS[name].buttonClass}
                onClick={() => {
                  setError(null);
                  setAsking(name);
                }}
              >
                {ORDER_ACTIONS[name].button}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (asking === 'edit') {
    return (
      <EditDatePrice
        order={order}
        onSaved={(message) => {
          setAsking(null);
          onDone(message);
        }}
        onClose={() => setAsking(null)}
      />
    );
  }

  const action = ORDER_ACTIONS[asking];
  async function confirm() {
    setSaving(true);
    setError(null);
    try {
      await api(`/orders/${order.order_id}`, { method: 'PATCH', body: { status: action.status } });
      setAsking(null);
      onDone(action.done(order));
    } catch (failure) {
      setError(failure);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`confirm confirm-${asking}`} role="group" aria-labelledby="order-action-question">
      <p id="order-action-question">
        <strong>{action.question(order)}</strong> {action.detail(order)}
      </p>
      <div className="form-actions">
        <button type="button" className={action.yesClass} disabled={saving} onClick={confirm}>
          {saving ? action.busy : action.yes}
        </button>
        <button type="button" className="button button-secondary" disabled={saving} onClick={() => setAsking(null)}>
          {action.no}
        </button>
      </div>
      {error && <ErrorMessage error={error} />}
    </div>
  );
}

// Changes an open order's delivery date and price (US-6.9), with the same
// rules and messages as New order: the delivery date on or after the order
// date, and a price of 0 or more. Only what was changed is sent; with
// nothing changed, Save just closes the form.
function EditDatePrice({ order, onSaved, onClose }) {
  const [deliveryDate, setDeliveryDate] = useState(order.delivery_date);
  const [price, setPrice] = useState(String(order.total_price));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  // Set straight away, so pressing Enter twice can't send a second request.
  const busy = useRef(false);

  const fieldProps = (key) => ({
    id: key,
    'aria-invalid': errors[key] ? true : undefined,
    'aria-describedby': errors[key] ? `${key}-error` : undefined,
  });

  async function save(event) {
    event.preventDefault();
    if (busy.current) return;
    const found = {};
    if (!deliveryDate) found['edit-delivery-date'] = 'Delivery date is required.';
    else if (deliveryDate < order.order_date) found['edit-delivery-date'] = DATES_WRONG_WAY;
    const priceProblem = checkPrice(price);
    if (priceProblem) found['edit-price'] = priceProblem;
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const body = {};
    if (deliveryDate !== order.delivery_date) body.delivery_date = deliveryDate;
    const newPrice = Number(price.trim());
    if (newPrice !== Number(order.total_price)) body.total_price = newPrice;
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }

    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      await api(`/orders/${order.order_id}`, { method: 'PATCH', body });
      const changed = [];
      if (body.delivery_date) changed.push(`delivery date to ${formatDate(body.delivery_date)}`);
      if (body.total_price !== undefined) changed.push(`price to ${formatMoney(body.total_price)}`);
      const text = changed.join(' and ');
      onSaved(`Changed the ${text}.`);
    } catch (failure) {
      setError(failure);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <form className="order-edit" onSubmit={save} noValidate aria-label={`Edit the date and price of order ${order.order_id}`}>
      <div className="order-pair">
        <Field id="edit-delivery-date" label="Delivery date" error={errors['edit-delivery-date']}>
          <input
            {...fieldProps('edit-delivery-date')}
            type="date"
            min={order.order_date}
            value={deliveryDate}
            onChange={(event) => setDeliveryDate(event.target.value)}
          />
        </Field>
        <Field id="edit-price" label="Price (Rs)" error={errors['edit-price']}>
          <input
            {...fieldProps('edit-price')}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={12}
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
        </Field>
      </div>
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="button button-secondary" disabled={saving} onClick={onClose}>
          Cancel
        </button>
      </div>
      {error && <ErrorMessage error={error} />}
    </form>
  );
}

function PaymentField({ order, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState(order.payment_status);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  // Set straight away, so a second click can't send a second request.
  const busy = useRef(false);
  const label = PAYMENT_STATUS[order.payment_status] ?? order.payment_status;

  if (!order.actions?.change_payment?.allowed) return label;
  if (!editing) {
    return (
      <span className="payment-field">
        {label}{' '}
        <button
          type="button"
          className="button button-small button-secondary"
          onClick={() => {
            setChoice(order.payment_status);
            setError(null);
            setEditing(true);
          }}
        >
          Change payment
        </button>
      </span>
    );
  }

  async function save(event) {
    event.preventDefault();
    if (busy.current) return;
    // Nothing changed: nothing to send.
    if (choice === order.payment_status) {
      setEditing(false);
      return;
    }
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      await api(`/orders/${order.order_id}`, { method: 'PATCH', body: { payment_status: choice } });
      setEditing(false);
      onSaved(PAYMENT_STATUS[choice]);
    } catch (failure) {
      setError(failure);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <form className="payment-form" onSubmit={save}>
      <select aria-label="New payment" value={choice} onChange={(event) => setChoice(event.target.value)}>
        {PAYMENTS.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
      <div className="form-actions">
        <button type="submit" className="button button-small" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          className="button button-small button-secondary"
          disabled={saving}
          onClick={() => setEditing(false)}
        >
          Cancel
        </button>
      </div>
      {error && <ErrorMessage error={error} />}
    </form>
  );
}

function OrderNotFound({ id }) {
  return (
    <>
      <h1>Order not found</h1>
      <EmptyState
        title={`There is no order ${id}.`}
        action={
          <Link className="button" to="/orders">
            Go to Orders
          </Link>
        }
      />
    </>
  );
}

function OrderSection({ id, title, action, children }) {
  return (
    <section className="section" aria-labelledby={id}>
      <div className="section-header">
        <h2 id={id}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

// Each fabric with the garments made from it ("for garments 1 and 3").
function OrderFabrics({ fabrics, garments }) {
  const numbersOf = (fabricId) =>
    garments.flatMap((garment, index) => (garment.fabric_id === fabricId ? [index + 1] : []));
  const usedBy = (numbers) =>
    numbers.length === 1
      ? `for garment ${numbers[0]}`
      : `for garments ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;
  return (
    <OrderSection id="order-fabrics" title="Fabrics">
      <ul className="results" aria-labelledby="order-fabrics">
        {fabrics.map((fabric) => {
          const numbers = numbersOf(fabric.fabric_id);
          return (
            <li key={fabric.fabric_id} className="result result-main">
              <span className="result-name">
                {fabric.fabric_type}, {fabric.color}
              </span>
              {numbers.length > 0 && <span className="muted">{usedBy(numbers)}</span>}
            </li>
          );
        })}
      </ul>
    </OrderSection>
  );
}

// Each garment of the order. While the order is open (the API's actions),
// each garment can be given to a worker, or to another one (US-7.1), once
// it has a worker its status can be changed (US-7.2), and until work on it
// starts it can be removed (US-7.3).
function OrderGarments({
  order,
  garments,
  orderStatus,
  canAssign = false,
  canChangeStatus = false,
  canRemove = false,
  onChanged,
}) {
  return (
    <OrderSection id="order-garments" title={`Garments (${garments.length})`}>
      <ul className="results" aria-labelledby="order-garments">
        {garments.map((garment, index) => (
          <OrderGarment
            key={garment.garment_id}
            garment={garment}
            number={index + 1}
            orderStatus={orderStatus}
            canAssign={canAssign}
            canChangeStatus={canChangeStatus}
            canRemove={canRemove}
            order={order}
            sharesFabric={garments.some((other) => other !== garment && other.fabric_id === garment.fabric_id)}
            onChanged={onChanged}
          />
        ))}
      </ul>
    </OrderSection>
  );
}

function OrderGarment({ garment, number, orderStatus, canAssign, canChangeStatus, canRemove, order, sharesFabric, onChanged }) {
  const [changing, setChanging] = useState(false);
  const [removing, setRemoving] = useState(false);
  // Only a garment whose work hasn't started can be removed. When it can't
  // be (it's the order's last garment), asking says why instead.
  const removeOffered = canRemove && garment.status === 'not_started';
  // Work can't start without a worker, so until it has one there is
  // nothing to change the status to.
  const statusOffered = canChangeStatus && Boolean(garment.worker_id);
  return (
    <li className="result order-garment">
      <div className="result-main">
        <span className="result-name">
          Garment {number}: {garment.type_name}
        </span>
        <span className="badge">{GARMENT_STATUS[garment.status] ?? garment.status}</span>
        {statusOffered && !changing && (
          <button type="button" className="button button-small button-secondary" onClick={() => setChanging(true)}>
            Change status
          </button>
        )}
        {removeOffered && !removing && (
          <button
            type="button"
            className="button button-small button-secondary button-danger-outline"
            onClick={() => setRemoving(true)}
          >
            Remove
          </button>
        )}
      </div>
      {removeOffered && removing && (
        <RemoveGarment
          garment={garment}
          number={number}
          order={order}
          sharesFabric={sharesFabric}
          onClose={() => setRemoving(false)}
          onRemoved={onChanged}
        />
      )}
      {statusOffered && changing && (
        <StatusChoice
          garment={garment}
          number={number}
          orderStatus={orderStatus}
          onClose={() => setChanging(false)}
          onSaved={(message) => {
            setChanging(false);
            onChanged(message);
          }}
        />
      )}
      <dl className="order-garment-details">
        <div>
          <dt>Fabric</dt>
          <dd>
            {garment.fabric_type}, {garment.color}
          </dd>
        </div>
        <div>
          <dt>Design options</dt>
          <dd>{garment.options || 'None'}</dd>
        </div>
        <div>
          <dt>Worker</dt>
          <dd>
            {garment.worker_id ? (
              <>
                <Link to={`/workers/${garment.worker_id}`}>{garment.worker_name}</Link> (
                {roleLabel(garment.worker_role)})
              </>
            ) : (
              'Not assigned yet'
            )}
            {canChangeStatus && !garment.worker_id && (
              <span className="garment-note">Assign a worker before work starts.</span>
            )}
            {canAssign && <AssignWorker garment={garment} number={number} onAssigned={onChanged} />}
          </dd>
        </div>
        {garment.notes && (
          <div>
            <dt>Notes</dt>
            <dd>{garment.notes}</dd>
          </div>
        )}
      </dl>
    </li>
  );
}

// Removes a garment whose work hasn't started (US-7.3), after asking
// first. Its options go with it, and its fabric too if no other garment is
// made from it. The price is kept, and can be changed with Edit date and
// price. The order's last garment can't be removed: the API's reason says
// to cancel the order instead, shown here before anything is sent.
function RemoveGarment({ garment, number, order, sharesFabric, onClose, onRemoved }) {
  const [error, setError] = useState(null);
  // While removing, both buttons are disabled, so a second click sends nothing.
  const [saving, setSaving] = useState(false);
  const questionId = `remove-question-${garment.garment_id}`;
  const refusal = garment.remove && !garment.remove.allowed ? garment.remove.reason : null;

  if (refusal) {
    return (
      <div className="confirm confirm-remove" role="group" aria-labelledby={questionId}>
        <p id={questionId}>{refusal}</p>
        <div className="form-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    );
  }

  async function confirm() {
    setSaving(true);
    setError(null);
    try {
      const removed = await api(`/garments/${garment.garment_id}`, { method: 'DELETE' });
      const left = removed.number_of_garments;
      let message = `Garment ${number} (${garment.type_name}) removed. Order ${removed.order_id} now has ${left} garment${
        left === 1 ? '' : 's'
      }.`;
      if (removed.order_status !== order.status) {
        message += ` It is now ${ORDER_STATUS[removed.order_status]}.`;
      }
      onRemoved(message);
    } catch (failure) {
      setError(failure);
      setSaving(false);
    }
  }

  return (
    <div className="confirm confirm-remove" role="group" aria-labelledby={questionId}>
      <p id={questionId}>
        <strong>
          Remove garment {number} ({garment.type_name})?
        </strong>{' '}
        {sharesFabric ? '' : `Its fabric (${garment.fabric_type}, ${garment.color}) goes with it. `}
        The price stays {formatMoney(order.total_price)}; change it with Edit date and price if needed.
      </p>
      <div className="form-actions">
        <button type="button" className="button button-danger" disabled={saving} onClick={confirm}>
          {saving ? 'Removing…' : 'Yes, remove garment'}
        </button>
        <button type="button" className="button button-secondary" disabled={saving} onClick={onClose}>
          Keep garment
        </button>
      </div>
      {error && <ErrorMessage error={error} />}
    </div>
  );
}

// Changes a garment's status (US-7.2): any of the four, so a mistake can
// be put right. The order's status follows its garments (the database's
// trg_garment_sync_order), and the notice says when it moves, such as to
// Ready once every garment is completed. Saving the same status, or
// Cancel, sends nothing.
function StatusChoice({ garment, number, orderStatus, onClose, onSaved }) {
  const [choice, setChoice] = useState(garment.status);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  // Set straight away, so pressing Enter twice can't send a second request.
  const busy = useRef(false);
  const id = `status-${garment.garment_id}`;

  async function save(event) {
    event.preventDefault();
    if (busy.current) return;
    if (choice === garment.status) {
      onClose();
      return;
    }
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const saved = await api(`/garments/${garment.garment_id}`, { method: 'PATCH', body: { status: choice } });
      let message = `Garment ${number} is now ${GARMENT_STATUS[saved.status]}.`;
      if (saved.order_status !== orderStatus) {
        message += ` Order ${saved.order_id} is now ${ORDER_STATUS[saved.order_status]}.`;
      }
      onSaved(message);
    } catch (failure) {
      setError(failure);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <form className="assign-form status-form" onSubmit={save} noValidate>
      <div className="field">
        <label htmlFor={id}>Status of garment {number}</label>
        <select id={id} value={choice} onChange={(event) => setChoice(event.target.value)}>
          {Object.entries(GARMENT_STATUS).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </div>
      <div className="form-actions">
        <button type="submit" className="button button-small" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="button button-small button-secondary" disabled={saving} onClick={onClose}>
          Cancel
        </button>
      </div>
      {error && <ErrorMessage error={error} />}
    </form>
  );
}

// Gives a garment to a worker (US-7.1). The list offers only available
// workers, each with their role, loaded when it opens. A garment has one
// worker, so saving replaces the one it had; saving the same worker, or
// Cancel, sends nothing.
function AssignWorker({ garment, number, onAssigned }) {
  const [open, setOpen] = useState(false);
  const label = garment.worker_id ? 'Change worker' : 'Assign worker';
  if (!open) {
    return (
      <span className="assign-worker">
        <button type="button" className="button button-small button-secondary" onClick={() => setOpen(true)}>
          {label}
        </button>
      </span>
    );
  }
  return (
    <WorkerChoice
      garment={garment}
      number={number}
      onClose={() => setOpen(false)}
      onAssigned={(message) => {
        setOpen(false);
        onAssigned(message);
      }}
    />
  );
}

function WorkerChoice({ garment, number, onClose, onAssigned }) {
  const workers = useApi('/workers?available=true');
  const [choice, setChoice] = useState('');
  const [problem, setProblem] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  // Set straight away, so pressing Enter twice can't send a second request.
  const busy = useRef(false);
  const id = `assign-${garment.garment_id}`;

  // Start at the garment's worker once the list is in, if they're on it.
  const loaded = workers.data;
  useEffect(() => {
    if (loaded?.some((worker) => worker.worker_id === garment.worker_id)) setChoice(String(garment.worker_id));
  }, [loaded, garment.worker_id]);

  if (workers.error) return <ErrorMessage error={workers.error} onRetry={workers.reload} />;
  if (!loaded) return <Loading />;
  if (loaded.length === 0) {
    return (
      <div className="assign-form">
        <p className="order-actions-note">
          No workers are available right now. A worker can be marked available on their page in{' '}
          <Link to="/workers">Workers</Link>.
        </p>
        <button type="button" className="button button-small button-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    );
  }

  async function save(event) {
    event.preventDefault();
    if (busy.current) return;
    if (!choice) {
      setProblem('Choose a worker.');
      return;
    }
    setProblem(null);
    if (Number(choice) === garment.worker_id) {
      onClose();
      return;
    }
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const saved = await api(`/garments/${garment.garment_id}`, { method: 'PATCH', body: { worker_id: Number(choice) } });
      onAssigned(`Garment ${number} given to ${saved.worker_name} (${roleLabel(saved.worker_role)}).`);
    } catch (failure) {
      setError(failure);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <form className="assign-form" onSubmit={save} noValidate>
      <div className={problem ? 'field field-invalid' : 'field'}>
        <label htmlFor={id}>Worker for garment {number}</label>
        <select
          id={id}
          value={choice}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${id}-error` : undefined}
          onChange={(event) => setChoice(event.target.value)}
        >
          <option value="">Choose a worker</option>
          {loaded.map((worker) => (
            <option key={worker.worker_id} value={worker.worker_id}>
              {worker.name} ({roleLabel(worker.role)})
            </option>
          ))}
        </select>
        {problem && (
          <p className="field-error" id={`${id}-error`}>
            {problem}
          </p>
        )}
      </div>
      <div className="form-actions">
        <button type="submit" className="button button-small" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="button button-small button-secondary" disabled={saving} onClick={onClose}>
          Cancel
        </button>
      </div>
      {error && <ErrorMessage error={error} />}
    </form>
  );
}

// The alterations made to this order. Only a delivered order can have them,
// so for others the section is left out. New alteration opens the order
// form with the customer and this order filled in.
function Alterations({ order }) {
  if (order.alterations.length === 0 && order.status !== 'delivered') return null;
  return (
    <OrderSection
      id="order-alterations"
      title="Alterations"
      action={
        order.actions?.new_alteration?.allowed && (
          <Link className="button" to={`/orders/new?customer=${order.customer_id}&original=${order.order_id}`}>
            + New alteration
          </Link>
        )
      }
    >
      {order.alterations.length === 0 ? (
        <p className="muted">No alterations of this order.</p>
      ) : (
        <ul className="results" aria-labelledby="order-alterations">
          {order.alterations.map((alteration) => (
            <li key={alteration.order_id} className="result result-main">
              <Link className="result-name" to={`/orders/${alteration.order_id}`}>
                Order {alteration.order_id}
              </Link>
              <span className={`badge badge-${alteration.status}`}>
                {ORDER_STATUS[alteration.status] ?? alteration.status}
              </span>
              <span className="muted">
                Booked {formatDate(alteration.order_date)} · Delivery {formatDate(alteration.delivery_date)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </OrderSection>
  );
}

// ---- New order -----------------------------------------------------------

export function NewOrderPage() {
  const [searchParams] = useSearchParams();
  const customerId = searchParams.get('customer');
  const originalId = searchParams.get('original');
  if (!customerId) return <ChooseCustomer />;
  return originalId ? <AlterationForCustomer id={customerId} originalId={originalId} /> : <OrderForCustomer id={customerId} />;
}

// ---- Choosing the customer ---------------------------------------------------

// The search is kept in the address (?q=...), as on Customers.
function ChooseCustomer() {
  const [searchParams, setSearchParams] = useSearchParams();
  const searched = searchParams.get('q') ?? '';
  const [typed, setTyped] = useState(searched);
  useEffect(() => setTyped(searched), [searched]);
  const result = useApi(searched ? `/customers?q=${encodeURIComponent(searched)}` : null);

  function submit(event) {
    event.preventDefault();
    const q = typed.trim();
    setSearchParams(q ? { q } : {});
  }

  return (
    <>
      <h1>New order</h1>
      <p className="lead">
        Who is the order for? Each family member gets their own order, so choose the person the clothes are for.
      </p>
      <form className="search" role="search" onSubmit={submit}>
        <label htmlFor="order-customer-search">Find the customer by phone number or name</label>
        <div className="search-row">
          <input
            id="order-customer-search"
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
      {searched && (
        <Loaded result={result} isEmpty={(rows) => rows.length === 0} empty={<NoCustomer searched={searched} />}>
          {(rows) => <CustomerChoices rows={rows} />}
        </Loaded>
      )}
    </>
  );
}

function NoCustomer({ searched }) {
  const isPhone = /^[\d\s-]+$/.test(searched) && /\d/.test(searched);
  const query = isPhone ? { phone: searched.replace(/\s+/g, '') } : { name: searched };
  return (
    <EmptyState
      title="No customer found"
      action={
        <Link className="button" to={`/customers/new?${new URLSearchParams(query)}`}>
          + Register new customer
        </Link>
      }
    >
      Nothing matches &ldquo;{searched}&rdquo;. Register the customer first, then book the order from their profile.
    </EmptyState>
  );
}

const orderFor = (customerId) => `/orders/new?customer=${customerId}`;

function CustomerChoices({ rows }) {
  return (
    <ul className="results" aria-label="Choose the customer">
      {rows.map((row) => (
        <li key={row.customer_id} className="result">
          <div className="result-main">
            <Link className="result-name" to={orderFor(row.customer_id)}>
              {row.name}
            </Link>
            <span>{formatPhone(row.phone)}</span>
          </div>
          {row.main_account_id && <p className="result-note">Family member of {row.main_account_name}</p>}
          {row.family.length > 0 && (
            <ul className="family" aria-label={`Family members of ${row.name}`}>
              {row.family.map((member) => (
                <li key={member.customer_id}>
                  <Link to={orderFor(member.customer_id)}>{member.name}</Link>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

// ---- The order form -----------------------------------------------------------

function OrderForCustomer({ id }) {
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

  const person = customer.data;
  return (
    <>
      <h1>New order</h1>
      <p className="lead">
        For <Link to={`/customers/${person.customer_id}`}>{person.name}</Link>
        {person.main_account_id && ` (family member of ${person.main_account_name})`} ·{' '}
        <Link to="/orders/new">Choose another customer</Link>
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
          Add the garment types you make first.
        </EmptyState>
      ) : (
        <OrderForm customer={person} types={types.data} />
      )}
    </>
  );
}

// The form for an alteration of a delivered order of this customer. The
// API checks this again when booking.
function AlterationForCustomer({ id, originalId }) {
  const customer = useApi(`/customers/${encodeURIComponent(id)}`);
  const original = useApi(`/orders/${encodeURIComponent(originalId)}`);
  const types = useApi('/garment-types');

  if (customer.error?.status === 404) return <CustomerNotFound id={id} />;
  if (original.error?.status === 404) return <OrderNotFound id={originalId} />;
  const error = customer.error ?? original.error ?? types.error;
  if (error) {
    return (
      <ErrorMessage
        error={error}
        onRetry={() => {
          customer.reload();
          original.reload();
          types.reload();
        }}
      />
    );
  }
  if (!customer.data || !original.data || !types.data) return <Loading />;

  const person = customer.data;
  const order = original.data;
  const backToOrder = (
    <Link className="button" to={`/orders/${order.order_id}`}>
      Go to Order {order.order_id}
    </Link>
  );
  let refused = null;
  if (order.customer_id !== person.customer_id) {
    refused = `Order ${order.order_id} belongs to a different customer, so it can't be altered for this one.`;
  } else if (!order.actions.new_alteration.allowed) {
    refused = order.actions.new_alteration.reason;
  }
  if (refused) {
    return (
      <>
        <h1>New alteration</h1>
        <EmptyState title="This order can't be altered" action={backToOrder}>
          {refused}
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <h1>New alteration</h1>
      <p className="lead">
        For <Link to={`/customers/${person.customer_id}`}>{person.name}</Link>
        {person.main_account_id && ` (family member of ${person.main_account_name})`} · Alteration of{' '}
        <Link to={`/orders/${order.order_id}`}>Order {order.order_id}</Link>, delivered{' '}
        {formatDate(order.delivery_date)}
      </p>
      <p className="field-hint">
        The alteration has its own dates, price and payment. Add the garments being altered and the fabric they are
        made of.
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
          Add the garment types you make first.
        </EmptyState>
      ) : (
        <OrderForm customer={person} types={types.data} original={order} />
      )}
    </>
  );
}

// Fabrics and garments have a key of their own, so a garment keeps its
// fabric when another fabric is removed. The API is sent each garment's
// fabric as its place in the list (fabric_index).
// With `original` it books an alteration of that order.
function OrderForm({ customer, types, original = null }) {
  const navigate = useNavigate();
  const nextKey = useRef(2);
  const newKey = () => {
    nextKey.current += 1;
    return nextKey.current;
  };
  const [fabrics, setFabrics] = useState([{ key: 1, fabric_type: '', color: '' }]);
  const [garments, setGarments] = useState([{ key: 2, garment_type_id: '', fabric: 1, options: {}, notes: '' }]);
  const [orderDate, setOrderDate] = useState(today);
  const [deliveryDate, setDeliveryDate] = useState('');
  const [price, setPrice] = useState('');
  const [payment, setPayment] = useState('unpaid');
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  // Set straight away, so a second click can't book a second order.
  const busy = useRef(false);

  const changeFabric = (key, changes) =>
    setFabrics((list) => list.map((fabric) => (fabric.key === key ? { ...fabric, ...changes } : fabric)));
  const changeGarment = (key, changes) =>
    setGarments((list) => list.map((garment) => (garment.key === key ? { ...garment, ...changes } : garment)));

  function removeFabric(key) {
    setFabrics((list) => list.filter((fabric) => fabric.key !== key));
    // Its garments need another fabric.
    setGarments((list) => list.map((garment) => (garment.fabric === key ? { ...garment, fabric: '' } : garment)));
  }

  async function save(event) {
    event.preventDefault();
    if (busy.current) return;

    const found = {};
    fabrics.forEach((fabric, index) => {
      const n = index + 1;
      if (!fabric.fabric_type.trim()) found[`fabric-${fabric.key}-type`] = `Fabric ${n} type is required.`;
      if (!fabric.color.trim()) found[`fabric-${fabric.key}-color`] = `Fabric ${n} colour is required.`;
      if (!garments.some((garment) => garment.fabric === fabric.key)) {
        const named =
          fabric.fabric_type.trim() && fabric.color.trim()
            ? ` (${fabric.fabric_type.trim()}, ${fabric.color.trim()})`
            : '';
        found[`fabric-${fabric.key}`] =
          `Fabric ${n}${named} isn't used by any garment. Choose it for a garment, or remove it.`;
      }
    });
    garments.forEach((garment, index) => {
      const n = index + 1;
      if (!garment.garment_type_id) found[`garment-${garment.key}-type`] = `Choose a type for garment ${n}.`;
      if (!garment.fabric) found[`garment-${garment.key}-fabric`] = `Choose a fabric for garment ${n}.`;
    });
    if (!orderDate) found['order-date'] = 'Order date is required.';
    if (!deliveryDate) found['delivery-date'] = 'Delivery date is required.';
    else if (orderDate && deliveryDate < orderDate) found['delivery-date'] = DATES_WRONG_WAY;
    const priceProblem = checkPrice(price);
    if (priceProblem) found.price = priceProblem;

    setErrors(found);
    if (Object.keys(found).length > 0) {
      setSaveError(new Error(CHECK_FIELDS));
      return;
    }
    setSaveError(null);

    busy.current = true;
    setSaving(true);
    try {
      const { order_id: orderId } = await api('/orders', {
        method: 'POST',
        body: {
          customer_id: customer.customer_id,
          ...(original && { original_order_id: original.order_id }),
          order_date: orderDate,
          delivery_date: deliveryDate,
          total_price: Number(price.trim()),
          payment_status: payment,
          fabrics: fabrics.map((fabric) => ({ fabric_type: fabric.fabric_type.trim(), color: fabric.color.trim() })),
          garments: garments.map((garment) => ({
            garment_type_id: Number(garment.garment_type_id),
            fabric_index: fabrics.findIndex((fabric) => fabric.key === garment.fabric),
            option_ids: Object.values(garment.options).filter(Boolean).map(Number),
            notes: garment.notes.trim(),
          })),
        },
      });
      navigate(`/customers/${customer.customer_id}`, { state: { booked: orderId } });
    } catch (error) {
      setSaveError(error);
      busy.current = false;
      setSaving(false);
    }
  }

  const fieldProps = (key) => ({
    id: key,
    'aria-invalid': errors[key] ? true : undefined,
    'aria-describedby': errors[key] ? `${key}-error` : undefined,
  });

  return (
    <form className="form order-form" onSubmit={save} noValidate>
      <fieldset className="group">
        <legend>Fabrics</legend>
        <p className="field-hint">The cloth the customer brought. Every fabric must be used by at least one garment.</p>
        {fabrics.map((fabric, index) => (
          <div key={fabric.key} className="order-item order-fabric" role="group" aria-label={`Fabric ${index + 1}`}>
            <p className="order-item-title">Fabric {index + 1}</p>
            <Field id={`fabric-${fabric.key}-type`} label="Type" error={errors[`fabric-${fabric.key}-type`]}>
              <input
                {...fieldProps(`fabric-${fabric.key}-type`)}
                type="text"
                maxLength={50}
                placeholder="For example Lawn"
                value={fabric.fabric_type}
                onChange={(event) => changeFabric(fabric.key, { fabric_type: event.target.value })}
              />
            </Field>
            <Field id={`fabric-${fabric.key}-color`} label="Colour" error={errors[`fabric-${fabric.key}-color`]}>
              <input
                {...fieldProps(`fabric-${fabric.key}-color`)}
                type="text"
                maxLength={30}
                placeholder="For example White"
                value={fabric.color}
                onChange={(event) => changeFabric(fabric.key, { color: event.target.value })}
              />
            </Field>
            {fabrics.length > 1 && (
              <button
                type="button"
                className="button button-secondary button-small order-remove"
                aria-label={`Remove fabric ${index + 1}`}
                onClick={() => removeFabric(fabric.key)}
              >
                Remove
              </button>
            )}
            {errors[`fabric-${fabric.key}`] && (
              <p className="field-error order-item-error">
                {errors[`fabric-${fabric.key}`]}
              </p>
            )}
          </div>
        ))}
        <button
          type="button"
          className="button button-secondary button-small"
          onClick={() => setFabrics((list) => [...list, { key: newKey(), fabric_type: '', color: '' }])}
        >
          + Add fabric
        </button>
      </fieldset>

      <fieldset className="group">
        <legend>Garments</legend>
        <p className="field-hint">What to make, each from one of the fabrics above.</p>
        {garments.map((garment, index) => (
          <GarmentFields
            key={garment.key}
            number={index + 1}
            garment={garment}
            customer={customer}
            types={types}
            fabrics={fabrics}
            errors={errors}
            fieldProps={fieldProps}
            onChange={(changes) => changeGarment(garment.key, changes)}
            onRemove={
              garments.length > 1
                ? () => setGarments((list) => list.filter((other) => other.key !== garment.key))
                : null
            }
          />
        ))}
        <button
          type="button"
          className="button button-secondary button-small"
          onClick={() =>
            setGarments((list) => [
              ...list,
              { key: newKey(), garment_type_id: '', fabric: fabrics[0]?.key ?? '', options: {}, notes: '' },
            ])
          }
        >
          + Add garment
        </button>
      </fieldset>

      <fieldset className="group">
        <legend>Dates and payment</legend>
        <div className="order-pair">
          <Field id="order-date" label="Order date" error={errors['order-date']}>
            <input
              {...fieldProps('order-date')}
              type="date"
              value={orderDate}
              onChange={(event) => setOrderDate(event.target.value)}
            />
          </Field>
          <Field id="delivery-date" label="Delivery date" error={errors['delivery-date']}>
            <input
              {...fieldProps('delivery-date')}
              type="date"
              min={orderDate || undefined}
              value={deliveryDate}
              onChange={(event) => setDeliveryDate(event.target.value)}
            />
          </Field>
          <Field id="price" label="Price (Rs)" error={errors.price}>
            <input
              {...fieldProps('price')}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              maxLength={12}
              placeholder="For example 4500"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
          </Field>
          <Field id="payment" label="Payment">
            <select id="payment" value={payment} onChange={(event) => setPayment(event.target.value)}>
              {PAYMENTS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </fieldset>

      {saveError && <ErrorMessage error={saveError} />}

      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          {saving ? 'Booking…' : original ? 'Book alteration' : 'Book order'}
        </button>
        <Link
          className="button button-secondary"
          to={original ? `/orders/${original.order_id}` : `/customers/${customer.customer_id}`}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}

function Field({ id, label, error, children }) {
  return (
    <div className={error ? 'field field-invalid' : 'field'}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

// One garment: its type, fabric, design options (at most one per category,
// decision D2: none at all is fine) and notes. Under the type, the
// customer's latest measurements for it, or a warning that there are none.
function GarmentFields({ number, garment, customer, types, fabrics, errors, fieldProps, onChange, onRemove }) {
  const details = useApi(garment.garment_type_id ? `/garment-types/${garment.garment_type_id}` : null);
  const prefix = `garment-${garment.key}`;
  const type = types.find((t) => String(t.garment_type_id) === String(garment.garment_type_id));

  return (
    <fieldset className="order-item order-garment">
      <legend>Garment {number}</legend>
      <div className="order-pair">
        <Field id={`${prefix}-type`} label="Garment type" error={errors[`${prefix}-type`]}>
          <select
            {...fieldProps(`${prefix}-type`)}
            value={garment.garment_type_id}
            onChange={(event) => onChange({ garment_type_id: event.target.value, options: {} })}
          >
            <option value="">Choose a type</option>
            {types.map((t) => (
              <option key={t.garment_type_id} value={t.garment_type_id}>
                {t.type_name}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${prefix}-fabric`} label="Fabric" error={errors[`${prefix}-fabric`]}>
          <select
            {...fieldProps(`${prefix}-fabric`)}
            value={garment.fabric}
            onChange={(event) => onChange({ fabric: event.target.value ? Number(event.target.value) : '' })}
          >
            <option value="">Choose a fabric</option>
            {fabrics.map((fabric, index) => {
              const named = [fabric.fabric_type.trim(), fabric.color.trim()].filter(Boolean).join(', ');
              return (
                <option key={fabric.key} value={fabric.key}>
                  Fabric {index + 1}
                  {named && `: ${named}`}
                </option>
              );
            })}
          </select>
        </Field>
      </div>

      {type && <LatestMeasurements customer={customer} type={type} />}

      {type &&
        (details.error ? (
          <ErrorMessage error={details.error} onRetry={details.reload} />
        ) : !details.data ? (
          <Loading label="Loading the design options…" />
        ) : (
          details.data.categories.length > 0 && (
            <div className="order-options" role="group" aria-label={`Design options for garment ${number}`}>
              {details.data.categories.map((category, index) => (
                <Field key={category.category} id={`${prefix}-option-${index}`} label={category.category}>
                  <select
                    id={`${prefix}-option-${index}`}
                    value={garment.options[category.category] ?? ''}
                    onChange={(event) =>
                      onChange({ options: { ...garment.options, [category.category]: event.target.value } })
                    }
                  >
                    <option value="">None</option>
                    {category.options.map((option) => (
                      <option key={option.option_id} value={option.option_id}>
                        {option.option_name}
                      </option>
                    ))}
                  </select>
                </Field>
              ))}
            </div>
          )
        ))}

      <Field id={`${prefix}-notes`} label="Notes (optional)">
        <textarea
          id={`${prefix}-notes`}
          rows={2}
          maxLength={1000}
          value={garment.notes}
          onChange={(event) => onChange({ notes: event.target.value })}
        />
      </Field>
      {onRemove && (
        <button
          type="button"
          className="button button-secondary button-small"
          aria-label={`Remove garment ${number}`}
          onClick={onRemove}
        >
          Remove
        </button>
      )}
    </fieldset>
  );
}

function LatestMeasurements({ customer, type }) {
  const group = customer.measurements.find((g) => g.garment_type_id === type.garment_type_id);
  if (!group) {
    return (
      <p className="warning">
        No {type.type_name} measurements recorded for {customer.name} yet. Record them before cutting starts.
      </p>
    );
  }
  return (
    <div className="order-measurements">
      <p className="field-hint">
        Latest {type.type_name} measurements, last recorded {formatDate(group.date_recorded)}
      </p>
      <dl className="measure-values" aria-label={`Latest ${type.type_name} measurements`}>
        {group.values.map((value) => (
          <div key={value.garment_measurement_id}>
            <dt>{value.measurement_name}</dt>
            <dd>{showValue(value.value, value.unit)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
