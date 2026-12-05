// The pages of areas that aren't built yet, and Page not found. Each area's
// screens are built in its own story and move to their own file
// (customers.jsx in Epic 2, garment-types.jsx in Epic 3, workers.jsx in Epic 5,
// orders in Epics 6 and 7); until then the page says so.

import { Link, useParams, useSearchParams } from 'react-router';

import { EmptyState } from '../components/States.jsx';

function Page({ title, children }) {
  return (
    <>
      <h1>{title}</h1>
      {children}
    </>
  );
}

function NotBuiltYet() {
  return (
    <EmptyState title="Nothing here yet">This part of TailorFlow is still being built.</EmptyState>
  );
}

export function HomePage() {
  return (
    <Page title="Home">
      <NotBuiltYet />
    </Page>
  );
}

export function OrdersPage() {
  return (
    <Page title="Orders">
      <NotBuiltYet />
    </Page>
  );
}

// The customer profile's buttons lead here until their stories are built:
// Record measurements (US-4.1) and New order (US-6.1).
function BackToCustomer({ id }) {
  return (
    <Link className="button" to={id ? `/customers/${encodeURIComponent(id)}` : '/customers'}>
      {id ? 'Back to the customer' : 'Go to Customers'}
    </Link>
  );
}

export function RecordMeasurementsPage() {
  const { id } = useParams();
  return (
    <Page title="Record measurements">
      <EmptyState title="Nothing here yet" action={<BackToCustomer id={id} />}>
        Recording measurements is still being built.
      </EmptyState>
    </Page>
  );
}

export function NewOrderPage() {
  const [searchParams] = useSearchParams();
  return (
    <Page title="New order">
      <EmptyState title="Nothing here yet" action={<BackToCustomer id={searchParams.get('customer')} />}>
        Booking an order is still being built.
      </EmptyState>
    </Page>
  );
}

// A worker's garments link to their order (US-5.3). The order page itself
// is built in US-6.4.
export function OrderPage() {
  const { id } = useParams();
  return (
    <Page title={`Order ${id}`}>
      <EmptyState
        title="Nothing here yet"
        action={
          <Link className="button" to="/orders">
            Go to Orders
          </Link>
        }
      >
        The order page is still being built.
      </EmptyState>
    </Page>
  );
}

// Any address the app doesn't know.
export function NotFoundPage() {
  return (
    <Page title="Page not found">
      <EmptyState
        title="There's no page at this address."
        action={
          <Link className="button" to="/">
            Go to Home
          </Link>
        }
      >
        The link may be old, or the address may have a typo.
      </EmptyState>
    </Page>
  );
}
