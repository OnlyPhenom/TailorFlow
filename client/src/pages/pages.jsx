// The pages of areas that aren't built yet, and Page not found. Each area's
// screens are built in its own story and move to their own file
// (customers.jsx in Epic 2, garment-types.jsx in Epic 3, workers.jsx in Epic 5,
// orders.jsx in Epics 6 and 7); until then the page says so.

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
