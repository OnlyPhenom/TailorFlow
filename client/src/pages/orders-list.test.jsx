// US-6.3: view and search orders. The API is replaced with fake replies.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const order = (changes) => ({
  order_id: 1,
  order_type: 'new',
  original_order_id: null,
  customer_id: 4,
  customer_name: 'Bilal Ahmed',
  phone: '03214567890',
  main_account_id: null,
  main_account_name: null,
  order_date: '2026-11-20',
  delivery_date: '2026-12-09',
  days_left: 2,
  overdue: false,
  number_of_garments: 2,
  total_price: 4500,
  status: 'booked',
  payment_status: 'advance',
  ...changes,
});

const LATE = order({
  order_id: 11,
  customer_id: 9,
  customer_name: 'Zain Ahmed',
  phone: '03000000111',
  delivery_date: '2026-12-04',
  days_left: -3,
  overdue: true,
  number_of_garments: 1,
  total_price: 2500.5,
  status: 'stitching',
  payment_status: 'unpaid',
});
const TODAY = order({
  order_id: 4,
  customer_id: 5,
  customer_name: 'Ali Ahmed',
  main_account_id: 4,
  main_account_name: 'Bilal Ahmed',
  delivery_date: '2026-12-07',
  days_left: 0,
  status: 'cutting',
});
const TOMORROW = order({ order_id: 8, delivery_date: '2026-12-08', days_left: 1, status: 'ready', payment_status: 'paid' });
const LATER = order({ order_id: 12, days_left: 8, delivery_date: '2026-12-15', total_price: 9500 });
const ALTERATION = order({ order_id: 13, order_type: 'alteration', original_order_id: 1, days_left: 12 });
const DELIVERED = order({
  order_id: 1,
  delivery_date: '2026-11-19',
  days_left: -18,
  status: 'delivered',
  payment_status: 'paid',
});

// A fake API: GET /orders (any filters) is answered by `onGet(url)`.
// Returns the list of URLs asked for.
function fakeApi({ list = [LATE, TODAY, TOMORROW, LATER], onGet = () => json(200, list) } = {}) {
  const asked = [];
  mockFetch((url) => {
    if (url === '/api/health') return healthy();
    if (url === '/api/orders' || url.startsWith('/api/orders?')) {
      asked.push(url);
      return onGet(url);
    }
    return json(200, {});
  });
  return asked;
}

let location;
function Address() {
  location = useLocation();
  return null;
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Address />
    </MemoryRouter>,
  );
}

const ordersList = () => screen.findByRole('list', { name: 'Orders' });
const rowsShown = async () =>
  within(await ordersList())
    .getAllByRole('listitem')
    .map((li) => li.textContent);

describe('orders list', () => {
  it('by default it shows open orders by delivery date, each with its customer, delivery, garments, price and payment', async () => {
    const asked = fakeApi();
    renderAt('/orders');
    expect(await rowsShown()).toEqual([
      'Order 11StitchingOverdueZain Ahmed · 0300-0000111Delivery 4 Dec 2026 · 3 days overdue · 1 garment · Rs 2,500.50, Unpaid',
      'Order 4CuttingAli Ahmed (family member of Bilal Ahmed) · 0321-4567890Delivery 7 Dec 2026 · Due today · 2 garments · Rs 4,500, Advance paid',
      'Order 8ReadyBilal Ahmed · 0321-4567890Delivery 8 Dec 2026 · Due tomorrow · 2 garments · Rs 4,500, Paid',
      'Order 12BookedBilal Ahmed · 0321-4567890Delivery 15 Dec 2026 · Due in 8 days · 2 garments · Rs 9,500, Advance paid',
    ]);
    // The order the API sent is the order shown; open orders only.
    expect(asked).toEqual(['/api/orders']);
    expect(screen.getByRole('status')).toHaveTextContent('4 open orders, by delivery date');
    expect(screen.getByLabelText('Status')).toHaveValue('');
    expect(screen.getByLabelText('Status')).toHaveDisplayValue('Open orders');

    // Each order opens its page; the customer opens their profile.
    const list = await ordersList();
    expect(within(list).getByRole('link', { name: 'Order 11' })).toHaveAttribute('href', '/orders/11');
    expect(within(list).getByRole('link', { name: 'Ali Ahmed' })).toHaveAttribute('href', '/customers/5');
    expect(screen.getByRole('link', { name: '+ New order' })).toHaveAttribute('href', '/orders/new');
  });

  it('an alteration is marked, and a delivered or cancelled order shows no days left', async () => {
    fakeApi({ list: [ALTERATION, DELIVERED, order({ order_id: 9, status: 'cancelled', days_left: 10 })] });
    renderAt('/orders?status=all');
    expect(await rowsShown()).toEqual([
      'Order 13 (alteration)BookedBilal Ahmed · 0321-4567890Delivery 9 Dec 2026 · Due in 12 days · 2 garments · Rs 4,500, Advance paid',
      'Order 1DeliveredBilal Ahmed · 0321-4567890Delivery 19 Nov 2026 · 2 garments · Rs 4,500, Paid',
      'Order 9CancelledBilal Ahmed · 0321-4567890Delivery 9 Dec 2026 · 2 garments · Rs 4,500, Advance paid',
    ]);
    expect(screen.getByRole('status')).toHaveTextContent('3 orders found');
  });

  it('overdue orders are highlighted, in words as well as colour', async () => {
    fakeApi();
    renderAt('/orders');
    const rows = within(await ordersList()).getAllByRole('listitem');
    expect(rows[0]).toHaveClass('order-overdue');
    expect(within(rows[0]).getByText('Overdue')).toHaveClass('badge-overdue');
    expect(within(rows[0]).getByText('3 days overdue')).toHaveClass('order-late');
    for (const row of rows.slice(1)) {
      expect(row).not.toHaveClass('order-overdue');
      expect(within(row).queryByText('Overdue')).not.toBeInTheDocument();
    }
  });

  it('one day overdue is "1 day overdue"', async () => {
    fakeApi({ list: [order({ days_left: -1, overdue: true })] });
    renderAt('/orders');
    expect(await screen.findByText('1 day overdue')).toBeInTheDocument();
  });
});

describe('filter orders', () => {
  it('status, payment and delivery filter the list as soon as they are chosen, and are kept in the address', async () => {
    const asked = fakeApi();
    renderAt('/orders');
    await ordersList();

    const options = (label) => within(screen.getByLabelText(label)).getAllByRole('option').map((o) => o.textContent);
    expect(options('Status')).toEqual([
      'Open orders',
      'All orders',
      'Booked',
      'Cutting',
      'Stitching',
      'Ready',
      'Delivered',
      'Cancelled',
    ]);
    expect(options('Payment')).toEqual(['Any payment', 'Unpaid', 'Advance paid', 'Paid']);
    expect(options('Delivery')).toEqual(['Any delivery date', 'Due today', 'Due in the next 7 days', 'Overdue']);

    await userEvent.selectOptions(screen.getByLabelText('Status'), 'All orders');
    await userEvent.selectOptions(screen.getByLabelText('Payment'), 'Unpaid');
    await userEvent.selectOptions(screen.getByLabelText('Delivery'), 'Overdue');
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'Stitching');
    await userEvent.selectOptions(screen.getByLabelText('Delivery'), 'Due today');
    await userEvent.selectOptions(screen.getByLabelText('Delivery'), 'Due in the next 7 days');
    await userEvent.selectOptions(screen.getByLabelText('Payment'), 'Any payment');
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'Open orders');
    await waitFor(() => expect(asked).toHaveLength(9));
    expect(asked).toEqual([
      '/api/orders',
      '/api/orders?status=all',
      '/api/orders?status=all&payment=unpaid',
      '/api/orders?status=all&payment=unpaid&due=overdue',
      '/api/orders?status=stitching&payment=unpaid&due=overdue',
      '/api/orders?status=stitching&payment=unpaid&due=today',
      '/api/orders?status=stitching&payment=unpaid&due=week',
      '/api/orders?status=stitching&due=week',
      '/api/orders?due=week',
    ]);
    expect(location.search).toBe('?due=week');
    expect(screen.getByRole('status')).toHaveTextContent('4 orders found');
  });

  it('a filtered address opens with those filters chosen', async () => {
    const asked = fakeApi();
    renderAt('/orders?status=cancelled&payment=paid&due=overdue&q=Bilal');
    await ordersList();
    expect(screen.getByLabelText('Status')).toHaveDisplayValue('Cancelled');
    expect(screen.getByLabelText('Payment')).toHaveDisplayValue('Paid');
    expect(screen.getByLabelText('Delivery')).toHaveDisplayValue('Overdue');
    expect(screen.getByLabelText('Order number, phone number or name')).toHaveValue('Bilal');
    expect(asked).toEqual(['/api/orders?q=Bilal&status=cancelled&payment=paid&due=overdue']);
  });
});

describe('search orders', () => {
  it('one box searches by order number, phone or name, with the filters chosen', async () => {
    const asked = fakeApi();
    renderAt('/orders');
    const box = screen.getByLabelText('Order number, phone number or name');
    expect(box).toHaveAttribute('type', 'search');
    await ordersList();

    await userEvent.type(box, '  #12 ');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.clear(box);
    await userEvent.type(box, '0321-4567{Enter}');
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'All orders');
    await userEvent.clear(box);
    await userEvent.type(box, 'bilal ahmed{Enter}');
    await waitFor(() => expect(asked).toHaveLength(5));
    expect(asked).toEqual([
      '/api/orders',
      '/api/orders?q=%2312',
      '/api/orders?q=0321-4567',
      '/api/orders?q=0321-4567&status=all',
      '/api/orders?q=bilal+ahmed&status=all',
    ]);
    expect(screen.getByRole('status')).toHaveTextContent('4 orders found');
  });
});

describe('no orders', () => {
  it('with no open orders, it says so and offers a new order', async () => {
    fakeApi({ list: [] });
    renderAt('/orders');
    expect(await screen.findByText('No open orders')).toBeInTheDocument();
    expect(screen.getByText(/booked, being made or ready to collect/)).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: '+ New order' });
    expect(links.at(-1)).toHaveAttribute('href', '/orders/new');
  });

  it('with no match, it says what was searched and goes back to the open orders', async () => {
    const asked = fakeApi({ onGet: (url) => json(200, url === '/api/orders' ? [LATER] : []) });
    renderAt('/orders?q=Nobody&due=today');
    expect(await screen.findByText('No order found')).toBeInTheDocument();
    expect(screen.getByText('Nothing matches “Nobody” with these filters.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: 'Show open orders' }));
    expect(await rowsShown()).toHaveLength(1);
    expect(screen.getByLabelText('Order number, phone number or name')).toHaveValue('');
    expect(screen.getByLabelText('Delivery')).toHaveDisplayValue('Any delivery date');
    expect(asked).toEqual(['/api/orders?q=Nobody&due=today', '/api/orders']);
  });

  it('with only filters and no match, it says no order matches them', async () => {
    fakeApi({ list: [] });
    renderAt('/orders?status=ready');
    expect(await screen.findByText('No order matches these filters.')).toBeInTheDocument();
  });

  it("the API's refusal is shown, with Try again", async () => {
    fakeApi({ onGet: () => json(400, { error: 'Due must be today, week or overdue.' }) });
    renderAt('/orders?due=soon');
    expect(await screen.findByRole('alert')).toHaveTextContent('Due must be today, week or overdue.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
