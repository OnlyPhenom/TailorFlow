// US-8.1: the Home screen. The API is replaced with fake replies.

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const SUMMARY = { due_today: 2, due_this_week: 6, overdue: 3, ready: 4 };

const order = (id, changes) => ({
  order_id: id,
  order_type: 'new',
  customer_id: 4,
  customer_name: 'Bilal Ahmed',
  phone: '03214567890',
  main_account_id: null,
  main_account_name: null,
  order_date: '2026-11-20',
  delivery_date: '2026-12-08',
  days_left: 1,
  overdue: false,
  number_of_garments: 2,
  total_price: 4500,
  status: 'stitching',
  payment_status: 'advance',
  ...changes,
});

// As the API sends them: soonest first, so overdue ones are on top.
const UPCOMING = [
  order(9, { delivery_date: '2026-12-03', days_left: -4, overdue: true, status: 'ready' }),
  order(5, { delivery_date: '2026-12-06', days_left: -1, overdue: true }),
  order(12, { delivery_date: '2026-12-07', days_left: 0 }),
  order(7, { delivery_date: '2026-12-08', days_left: 1 }),
  order(14, { delivery_date: '2026-12-10', days_left: 3 }),
  order(15, { delivery_date: '2026-12-12', days_left: 5 }),
  order(16, { delivery_date: '2026-12-14', days_left: 7 }),
];

// A fake API. `summary` and `upcoming` are the replies (a function answers
// each time it is asked). Returns the paths asked for.
function fakeApi({ summary = SUMMARY, upcoming = UPCOMING } = {}) {
  const asked = [];
  mockFetch((url) => {
    if (url === '/api/health') return healthy();
    asked.push(url);
    if (url === '/api/orders/summary') return typeof summary === 'function' ? summary() : json(200, summary);
    if (url === '/api/orders/upcoming') return json(200, upcoming);
    if (url.startsWith('/api/orders') || url.startsWith('/api/customers')) return json(200, []);
    return json(404, { error: 'Not found.' });
  });
  return asked;
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const counts = () => screen.getByRole('list', { name: 'Orders that need attention' });

describe('Home', () => {
  it('shows the four counts, in order', async () => {
    fakeApi();
    renderAt('/');
    await screen.findByRole('link', { name: '2 Due today' });
    expect(within(counts()).getAllByRole('link').map((link) => link.textContent)).toEqual([
      '2 Due today',
      '6 Due this week',
      '3 Overdue',
      '4 Ready for pickup',
    ]);
  });

  it('each count opens the order list with that filter', async () => {
    const tiles = [
      ['2 Due today', '/orders?due=today', '/api/orders?due=today', 'Delivery', 'Due today'],
      ['6 Due this week', '/orders?due=week', '/api/orders?due=week', 'Delivery', 'Due in the next 7 days'],
      ['3 Overdue', '/orders?due=overdue', '/api/orders?due=overdue', 'Delivery', 'Overdue'],
      ['4 Ready for pickup', '/orders?status=ready', '/api/orders?status=ready', 'Status', 'Ready'],
    ];
    for (const [name, href, request, filter, chosen] of tiles) {
      const asked = fakeApi();
      const { unmount } = renderAt('/');
      const tile = await screen.findByRole('link', { name });
      expect(tile).toHaveAttribute('href', href);
      await userEvent.click(tile);
      expect(await screen.findByRole('heading', { level: 1, name: 'Orders' })).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: filter })).toHaveDisplayValue(chosen);
      expect(asked).toContain(request);
      unmount();
    }
  });

  it('the overdue count is marked only when some orders are overdue', async () => {
    fakeApi();
    const { unmount } = renderAt('/');
    expect(await screen.findByRole('link', { name: '3 Overdue' })).toHaveClass('home-count-late');
    expect(screen.getByRole('link', { name: '2 Due today' })).not.toHaveClass('home-count-late');
    unmount();

    fakeApi({ summary: { ...SUMMARY, overdue: 0 } });
    renderAt('/');
    expect(await screen.findByRole('link', { name: '0 Overdue' })).not.toHaveClass('home-count-late');
  });

  it('a short list of the next upcoming deliveries, with a link to all of them', async () => {
    fakeApi();
    renderAt('/');
    const list = await screen.findByRole('list', { name: 'Upcoming deliveries' });
    // The first 5 of 7, in the order the API gives: overdue ones on top.
    expect(within(list).getAllByRole('link', { name: /^Order \d+$/ }).map((link) => link.textContent)).toEqual([
      'Order 9',
      'Order 5',
      'Order 12',
      'Order 7',
      'Order 14',
    ]);
    expect(screen.getByText('The next 5 of 7 to deliver, soonest first')).toBeInTheDocument();
    // Each row is as on Upcoming deliveries, and opens the order.
    expect(within(list).getAllByText('Overdue', { selector: '.badge' })).toHaveLength(2);
    expect(within(list).getByText('4 days overdue')).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: 'Order 9' })).toHaveAttribute('href', '/orders/9');

    await userEvent.click(screen.getByRole('link', { name: 'See all' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Upcoming deliveries' })).toBeInTheDocument();
  });

  it('a few deliveries are all shown; none says so', async () => {
    fakeApi({ upcoming: UPCOMING.slice(0, 3) });
    const { unmount } = renderAt('/');
    const list = await screen.findByRole('list', { name: 'Upcoming deliveries' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('3 to deliver, soonest first')).toBeInTheDocument();
    unmount();

    fakeApi({ upcoming: [] });
    renderAt('/');
    expect(await screen.findByText('Nothing due in the next 7 days')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Upcoming deliveries' })).not.toBeInTheDocument();
  });

  it('quick actions: Find customer, New customer and New order', async () => {
    const actions = [
      ['Find customer', '/customers', 'Customers'],
      ['+ New customer', '/customers/new', 'Register customer'],
      ['+ New order', '/orders/new', 'New order'],
    ];
    fakeApi();
    const first = renderAt('/');
    const nav = screen.getByRole('navigation', { name: 'Quick actions' });
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(actions.map(([label]) => label));
    first.unmount();
    for (const [label, href, heading] of actions) {
      fakeApi();
      const { unmount } = renderAt('/');
      const link = within(screen.getByRole('navigation', { name: 'Quick actions' })).getByRole('link', { name: label });
      expect(link).toHaveAttribute('href', href);
      await userEvent.click(link);
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
      unmount();
    }
  });

  it("if the counts can't load, the error says so and Try again loads them; the rest of the page still works", async () => {
    let failing = true;
    fakeApi({
      summary: () => (failing ? json(500, { error: 'Something went wrong on the server.' }) : json(200, SUMMARY)),
    });
    renderAt('/');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong on the server.');
    expect(await screen.findByRole('list', { name: 'Upcoming deliveries' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+ New order' })).toBeInTheDocument();

    failing = false;
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: '2 Due today' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
