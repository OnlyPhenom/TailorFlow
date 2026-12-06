// US-6.5: upcoming deliveries. The API is replaced with fake replies.

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const order = (id, changes) => ({
  order_id: id,
  order_type: 'new',
  customer_id: 4,
  customer_name: 'Bilal Ahmed',
  phone: '03214567890',
  main_account_id: null,
  main_account_name: null,
  order_date: '2026-11-20',
  delivery_date: '2026-12-07',
  days_left: 0,
  overdue: false,
  number_of_garments: 2,
  total_price: 4500,
  status: 'stitching',
  payment_status: 'advance',
  ...changes,
});

// As the API sends them: soonest first.
const UPCOMING = [
  order(9, { delivery_date: '2026-12-03', days_left: -4, overdue: true, status: 'ready', payment_status: 'paid' }),
  order(5, { delivery_date: '2026-12-06', days_left: -1, overdue: true, customer_name: 'Ali Ahmed', customer_id: 5, main_account_id: 4, main_account_name: 'Bilal Ahmed' }),
  order(12, { delivery_date: '2026-12-07', days_left: 0, order_type: 'alteration', number_of_garments: 1 }),
  order(7, { delivery_date: '2026-12-08', days_left: 1, status: 'booked', payment_status: 'unpaid' }),
  order(14, { delivery_date: '2026-12-14', days_left: 7, status: 'cutting', total_price: 9500.5 }),
];

function fakeApi(rows = UPCOMING) {
  const asked = [];
  mockFetch((url) => {
    if (url === '/api/health') return healthy();
    asked.push(url);
    if (url === '/api/orders/upcoming') return json(200, rows);
    if (url.startsWith('/api/orders?') || url === '/api/orders') return json(200, []);
    const match = /^\/api\/orders\/(\d+)$/.exec(url);
    if (match) {
      return json(200, {
        ...rows.find((row) => row.order_id === Number(match[1])),
        address: 'House 12',
        fabrics: [],
        garments: [],
        alterations: [],
        actions: {},
      });
    }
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

const rowsIn = (name) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);

describe('upcoming deliveries', () => {
  it('lists the orders from the API, grouped as overdue, due today and the next 7 days, soonest first', async () => {
    const asked = fakeApi();
    renderAt('/orders/upcoming');
    expect(await screen.findByRole('heading', { level: 1, name: 'Upcoming deliveries' })).toBeInTheDocument();
    expect(asked).toEqual(['/api/orders/upcoming']);
    expect(screen.getByRole('status')).toHaveTextContent('5 orders to deliver, 2 of them overdue');

    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Overdue (2)',
      'Due today (1)',
      'Due in the next 7 days (2)',
    ]);
    expect(rowsIn('Overdue (2)')).toEqual([
      'Order 9ReadyOverdueBilal Ahmed · 0321-4567890Delivery 3 Dec 2026 · 4 days overdue · 2 garments · Rs 4,500, Paid',
      'Order 5StitchingOverdueAli Ahmed (family member of Bilal Ahmed) · 0321-4567890Delivery 6 Dec 2026 · 1 day overdue · 2 garments · Rs 4,500, Advance paid',
    ]);
    expect(rowsIn('Due today (1)')).toEqual([
      'Order 12 (alteration)StitchingBilal Ahmed · 0321-4567890Delivery 7 Dec 2026 · Due today · 1 garment · Rs 4,500, Advance paid',
    ]);
    expect(rowsIn('Due in the next 7 days (2)')).toEqual([
      'Order 7BookedBilal Ahmed · 0321-4567890Delivery 8 Dec 2026 · Due tomorrow · 2 garments · Rs 4,500, Unpaid',
      'Order 14CuttingBilal Ahmed · 0321-4567890Delivery 14 Dec 2026 · Due in 7 days · 2 garments · Rs 9,500.50, Advance paid',
    ]);
  });

  it('overdue orders are marked in red, not by colour alone', async () => {
    fakeApi();
    renderAt('/orders/upcoming');
    const overdue = await screen.findByRole('list', { name: 'Overdue (2)' });
    const [first] = within(overdue).getAllByRole('listitem');
    expect(first).toHaveClass('order-overdue');
    expect(within(first).getByText('Overdue')).toHaveClass('badge-overdue');
    expect(within(first).getByText('4 days overdue')).toHaveClass('order-late');
    const later = within(screen.getByRole('list', { name: 'Due in the next 7 days (2)' })).getAllByRole('listitem')[0];
    expect(later).not.toHaveClass('order-overdue');
  });

  it('a group with no orders is left out, and the count has no overdue part', async () => {
    fakeApi(UPCOMING.slice(2));
    renderAt('/orders/upcoming');
    await screen.findByRole('heading', { name: 'Due today (1)' });
    expect(screen.getByRole('status')).toHaveTextContent(/^3 orders to deliver$/);
    expect(screen.queryByRole('heading', { name: /Overdue/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Due today (1)',
      'Due in the next 7 days (2)',
    ]);
  });

  it('with nothing due, it says so, with a way to Orders', async () => {
    fakeApi([]);
    renderAt('/orders/upcoming');
    expect(await screen.findByText('Nothing due in the next 7 days')).toBeInTheDocument();
    expect(screen.getByText('No open order is overdue or due in the next 7 days.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Orders' })).toHaveAttribute('href', '/orders');
  });

  it('Orders has an Upcoming deliveries button, and each order opens its page', async () => {
    fakeApi();
    renderAt('/orders');
    await userEvent.click(await screen.findByRole('link', { name: 'Upcoming deliveries' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Upcoming deliveries' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: 'Order 14' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Order 14' })).toBeInTheDocument();
  });

  it("the API's refusal is shown, with Try again", async () => {
    mockFetch((url) => (url === '/api/health' ? healthy() : json(500, { error: 'Something went wrong.' })));
    renderAt('/orders/upcoming');
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
