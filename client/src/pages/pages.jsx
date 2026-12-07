// Page not found. Each area's screens have their own file (customers.jsx,
// garment-types.jsx, workers.jsx, orders.jsx, and home.jsx for Home).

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
