// US-6.4: one order's page. The API is replaced with fake replies.

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const ACTIONS = {
  change_payment: { allowed: true },
  edit: { allowed: true },
  cancel: { allowed: false, reason: "Order 12 can't be cancelled because cutting has already started." },
  deliver: { allowed: false, reason: "Order 12 can't be delivered yet: the payment isn't marked as paid." },
  new_alteration: { allowed: false, reason: 'Only delivered orders can be altered. Order 12 is still stitching.' },
};

const ORDER = {
  order_id: 12,
  order_type: 'new',
  original_order_id: null,
  customer_id: 5,
  customer_name: 'Ali Ahmed',
  main_account_id: 4,
  main_account_name: 'Bilal Ahmed',
  phone: '03214567890',
  address: 'House 12, Model Town',
  order_date: '2026-11-29',
  delivery_date: '2026-12-04',
  days_left: -3,
  overdue: true,
  number_of_garments: 3,
  total_price: 9500.5,
  status: 'stitching',
  payment_status: 'advance',
  fabrics: [
    { fabric_id: 21, fabric_type: 'Lawn', color: 'White' },
    { fabric_id: 22, fabric_type: 'Raw silk', color: 'Navy' },
  ],
  garments: [
    {
      garment_id: 31,
      garment_type_id: 2,
      type_name: 'Kurta',
      fabric_id: 21,
      fabric_type: 'Lawn',
      color: 'White',
      worker_id: 7,
      worker_name: 'Rashid',
      worker_role: 'stitcher',
      status: 'stitching',
      notes: 'Loose fit at the chest',
      options: 'Collar: Band, Cuff: Round',
    },
    {
      garment_id: 32,
      garment_type_id: 3,
      type_name: 'Waistcoat',
      fabric_id: 22,
      fabric_type: 'Raw silk',
      color: 'Navy',
      worker_id: null,
      worker_name: null,
      worker_role: null,
      status: 'not_started',
      notes: null,
      options: '',
    },
    {
      garment_id: 33,
      garment_type_id: 4,
      type_name: 'Trouser',
      fabric_id: 21,
      fabric_type: 'Lawn',
      color: 'White',
      worker_id: 8,
      worker_name: 'Imran',
      worker_role: 'cutter',
      status: 'completed',
      notes: null,
      options: '',
    },
  ],
  alterations: [],
  actions: ACTIONS,
};

// A fake API: GET /orders/<id> answers from `orders`, or 404.
function fakeApi(orders) {
  const asked = [];
  mockFetch((url) => {
    if (url === '/api/health') return healthy();
    const match = /^\/api\/orders\/(.+)$/.exec(url);
    if (match) {
      asked.push(url);
      const order = orders[match[1]];
      return order ? json(200, order) : json(404, { error: 'Order not found.' });
    }
    if (url.startsWith('/api/orders')) return json(200, [{ ...ORDER, fabrics: undefined }]);
    return json(200, {});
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

// The details list as label → text.
const details = (list) =>
  Object.fromEntries(
    within(list)
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextElementSibling.textContent]),
  );

describe('order page', () => {
  it('shows the customer, dates, price, payment, status and fabrics', async () => {
    const asked = fakeApi({ 12: ORDER });
    renderAt('/orders/12');

    expect(await screen.findByRole('heading', { level: 1, name: 'Order 12' })).toBeInTheDocument();
    expect(asked).toEqual(['/api/orders/12']);
    expect(screen.getByText('Stitching', { selector: '.order-badges .badge' })).toBeInTheDocument();
    expect(screen.getByText('Overdue', { selector: '.badge' })).toHaveClass('badge-overdue');

    // The customer, and the main account of a family member, open their profiles.
    const lead = screen.getByText(/^For/);
    expect(lead).toHaveTextContent('For Ali Ahmed (family member of Bilal Ahmed)');
    expect(within(lead).getByRole('link', { name: 'Ali Ahmed' })).toHaveAttribute('href', '/customers/5');
    expect(within(lead).getByRole('link', { name: 'Bilal Ahmed' })).toHaveAttribute('href', '/customers/4');

    expect(details(document.querySelector('.order-details'))).toEqual({
      Phone: '0321-4567890',
      Address: 'House 12, Model Town',
      Booked: '29 Nov 2026',
      Delivery: '4 Dec 2026 · 3 days overdue',
      Price: 'Rs 9,500.50',
      // An open order's payment can be changed (US-6.6).
      Payment: 'Advance paid Change payment',
    });
    expect(screen.getByText('3 days overdue')).toHaveClass('order-late');

    // Each fabric, and the garments made from it.
    const fabrics = within(screen.getByRole('list', { name: 'Fabrics' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(fabrics).toEqual(['Lawn, Whitefor garments 1 and 3', 'Raw silk, Navyfor garment 2']);
  });

  it('each garment shows its type, fabric, options, worker, status and notes', async () => {
    fakeApi({ 12: ORDER });
    renderAt('/orders/12');
    const list = await screen.findByRole('list', { name: 'Garments (3)' });
    const [kurta, waistcoat, trouser] = within(list).getAllByRole('listitem');

    expect(within(kurta).getByText('Garment 1: Kurta')).toBeInTheDocument();
    expect(within(kurta).getByText('Stitching')).toHaveClass('badge');
    expect(details(kurta)).toEqual({
      Fabric: 'Lawn, White',
      'Design options': 'Collar: Band, Cuff: Round',
      Worker: 'Rashid (Stitcher)',
      Notes: 'Loose fit at the chest',
    });
    expect(within(kurta).getByRole('link', { name: 'Rashid' })).toHaveAttribute('href', '/workers/7');

    expect(within(waistcoat).getByText('Garment 2: Waistcoat')).toBeInTheDocument();
    expect(within(waistcoat).getByText('Not started')).toHaveClass('badge');
    // No options, no worker yet, and no notes: notes are left out.
    expect(details(waistcoat)).toEqual({
      Fabric: 'Raw silk, Navy',
      'Design options': 'None',
      Worker: 'Not assigned yet',
    });

    expect(within(trouser).getByText('Completed')).toHaveClass('badge');
    expect(details(trouser).Worker).toBe('Imran (Cutter)');
  });

  it('an order due today says so, with no Overdue badge', async () => {
    fakeApi({ 12: { ...ORDER, overdue: false, days_left: 0, delivery_date: '2026-12-07' } });
    renderAt('/orders/12');
    await screen.findByRole('heading', { level: 1, name: 'Order 12' });
    expect(details(document.querySelector('.order-details')).Delivery).toBe('7 Dec 2026 · Due today');
    expect(screen.getByText('Due today')).not.toHaveClass('order-late');
    expect(screen.queryByText('Overdue')).not.toBeInTheDocument();
  });

  it('a delivered order shows only its delivery date', async () => {
    fakeApi({ 14: { ...ORDER, order_id: 14, overdue: false, days_left: -9, status: 'delivered', payment_status: 'paid' } });
    renderAt('/orders/14');
    await screen.findByRole('heading', { level: 1, name: 'Order 14' });
    expect(details(document.querySelector('.order-details')).Delivery).toBe('4 Dec 2026');
  });
});

describe('original order and alterations', () => {
  it('an alteration links to its original order', async () => {
    fakeApi({
      7: { ...ORDER, order_id: 7, order_type: 'alteration', original_order_id: 6, main_account_id: null },
    });
    renderAt('/orders/7');
    expect(await screen.findByRole('heading', { level: 1, name: 'Order 7 (alteration)' })).toBeInTheDocument();
    expect(screen.getByText(/^For/)).toHaveTextContent('For Ali Ahmed · Alteration of Order 6');
    expect(screen.getByRole('link', { name: 'Order 6' })).toHaveAttribute('href', '/orders/6');
    expect(screen.queryByRole('heading', { name: 'Alterations' })).not.toBeInTheDocument();
  });

  it('a delivered order lists its alterations, each opening its page', async () => {
    const asked = fakeApi({
      6: {
        ...ORDER,
        order_id: 6,
        status: 'delivered',
        overdue: false,
        alterations: [
          { order_id: 7, order_date: '2026-12-02', delivery_date: '2026-12-06', status: 'stitching' },
          { order_id: 15, order_date: '2026-12-05', delivery_date: '2026-12-20', status: 'booked' },
        ],
      },
      7: { ...ORDER, order_id: 7, order_type: 'alteration', original_order_id: 6 },
    });
    renderAt('/orders/6');
    const list = await screen.findByRole('list', { name: 'Alterations' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Order 7StitchingBooked 2 Dec 2026 · Delivery 6 Dec 2026',
      'Order 15BookedBooked 5 Dec 2026 · Delivery 20 Dec 2026',
    ]);

    await userEvent.click(within(list).getByRole('link', { name: 'Order 7' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Order 7 (alteration)' })).toBeInTheDocument();
    expect(asked).toEqual(['/api/orders/6', '/api/orders/7']);
  });

  it('a delivered order with no alterations says so', async () => {
    fakeApi({ 6: { ...ORDER, order_id: 6, status: 'delivered', overdue: false } });
    renderAt('/orders/6');
    expect(await screen.findByText('No alterations of this order.')).toBeInTheDocument();
  });

  it('an open order has no Alterations section', async () => {
    fakeApi({ 12: ORDER });
    renderAt('/orders/12');
    await screen.findByRole('heading', { level: 1, name: 'Order 12' });
    expect(screen.queryByRole('heading', { name: 'Alterations' })).not.toBeInTheDocument();
  });
});

describe('getting to an order', () => {
  it('each order on Orders opens its page', async () => {
    fakeApi({ 12: ORDER });
    renderAt('/orders');
    await userEvent.click(await screen.findByRole('link', { name: 'Order 12' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Order 12' })).toBeInTheDocument();
  });

  it('an unknown order says so, with a way back to Orders', async () => {
    fakeApi({});
    renderAt('/orders/999');
    expect(await screen.findByRole('heading', { level: 1, name: 'Order not found' })).toBeInTheDocument();
    expect(screen.getByText('There is no order 999.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Orders' })).toHaveAttribute('href', '/orders');
  });

  it("the API's refusal is shown, with Try again", async () => {
    mockFetch((url) => (url === '/api/health' ? healthy() : json(400, { error: 'Order id must be a positive whole number.' })));
    renderAt('/orders/abc');
    expect(await screen.findByRole('alert')).toHaveTextContent('Order id must be a positive whole number.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
