// One page per area of the menu. Each area's screens are built in its own
// story (customers in Epic 2, garment types in Epic 3, workers in Epic 5,
// orders in Epics 6 and 7); until then the page says so.

import { Link } from 'react-router';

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

export function CustomersPage() {
  return (
    <Page title="Customers">
      <NotBuiltYet />
    </Page>
  );
}

export function WorkersPage() {
  return (
    <Page title="Workers">
      <NotBuiltYet />
    </Page>
  );
}

export function GarmentTypesPage() {
  return (
    <Page title="Garment types">
      <NotBuiltYet />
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
