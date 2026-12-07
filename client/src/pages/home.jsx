// Home (US-8.1): the start page. It shows what needs attention today and
// nothing more: four counts, the next few deliveries, and the three things
// the tailor starts most often.
//
// Each count opens the order list with the same filter, so the number on
// the tile is the number of orders the list shows:
//   Due today         /orders?due=today
//   Due this week     /orders?due=week      (today and the next 7 days)
//   Overdue           /orders?due=overdue
//   Ready for pickup  /orders?status=ready

import { Link } from 'react-router';

import { EmptyState, Loaded } from '../components/States.jsx';
import { useApi } from '../useApi.js';
import { OrderRow } from './orders.jsx';

// How many upcoming deliveries the page shows; the rest are a click away.
export const UPCOMING_SHOWN = 5;

const COUNTS = [
  ['due_today', 'Due today', '/orders?due=today'],
  ['due_this_week', 'Due this week', '/orders?due=week'],
  ['overdue', 'Overdue', '/orders?due=overdue'],
  ['ready', 'Ready for pickup', '/orders?status=ready'],
];

export function HomePage() {
  return (
    <>
      <div className="page-header">
        <h1>Home</h1>
        <nav className="actions" aria-label="Quick actions">
          <Link className="button button-secondary" to="/customers">
            Find customer
          </Link>
          <Link className="button button-secondary" to="/customers/new">
            + New customer
          </Link>
          <Link className="button" to="/orders/new">
            + New order
          </Link>
        </nav>
      </div>
      <Counts />
      <Upcoming />
    </>
  );
}

function Counts() {
  const result = useApi('/orders/summary');
  return (
    <section className="home-section">
      <Loaded result={result}>
        {(summary) => (
          <ul className="home-counts" aria-label="Orders that need attention">
            {COUNTS.map(([key, label, to]) => {
              const count = summary[key];
              const late = key === 'overdue' && count > 0;
              return (
                <li key={key}>
                  <Link className={late ? 'home-count home-count-late' : 'home-count'} to={to}>
                    <span className="home-count-number">{count}</span>{' '}
                    <span className="home-count-label">{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Loaded>
    </section>
  );
}

function Upcoming() {
  const result = useApi('/orders/upcoming');
  return (
    <section className="section home-section" aria-labelledby="home-upcoming">
      <div className="section-header">
        <h2 id="home-upcoming">Upcoming deliveries</h2>
        <Link to="/orders/upcoming">See all</Link>
      </div>
      <Loaded
        result={result}
        isEmpty={(rows) => rows.length === 0}
        empty={<EmptyState title="Nothing due in the next 7 days">No open order is overdue or due in the next 7 days.</EmptyState>}
      >
        {(rows) => (
          <>
            <p className="result-count">
              {rows.length > UPCOMING_SHOWN
                ? `The next ${UPCOMING_SHOWN} of ${rows.length} to deliver, soonest first`
                : `${rows.length} to deliver, soonest first`}
            </p>
            <ul className="results" aria-labelledby="home-upcoming">
              {rows.slice(0, UPCOMING_SHOWN).map((order) => (
                <OrderRow key={order.order_id} order={order} />
              ))}
            </ul>
          </>
        )}
      </Loaded>
    </section>
  );
}
