// US-6.2: book an alteration of a delivered order, from that order's page.
// The API is replaced with fake replies.

import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const BILAL = {
  customer_id: 4,
  name: 'Bilal Ahmed',
  main_account_id: null,
  main_account_name: null,
  phone: '03214567890',
  address: 'House 12, Model Town',
  date_registered: '2026-11-05',
  family: [],
  orders: [],
  measurements: [],
};
const KAMRAN = { ...BILAL, customer_id: 9, name: 'Kamran Ali', phone: '03001234567' };

const allowed = { allowed: true };
const locked = (reason) => ({ allowed: false, reason });

// Order 6 was delivered to Bilal; order 12 is still being stitched.
const DELIVERED = {
  order_id: 6,
  order_type: 'new',
  original_order_id: null,
  customer_id: 4,
  customer_name: 'Bilal Ahmed',
  main_account_id: null,
  main_account_name: null,
  phone: '03214567890',
  address: 'House 12, Model Town',
  order_date: '2026-11-25',
  delivery_date: '2026-12-04',
  days_left: -3,
  overdue: false,
  number_of_garments: 1,
  total_price: 6000,
  status: 'delivered',
  payment_status: 'paid',
  fabrics: [{ fabric_id: 21, fabric_type: 'Lawn', color: 'White' }],
  garments: [],
  alterations: [],
  actions: {
    change_payment: locked('Order 6 is delivered, so it can no longer be changed.'),
    edit: locked('Order 6 is delivered, so it can no longer be changed.'),
    cancel: locked('Order 6 is delivered, so it can no longer be changed.'),
    deliver: locked('Order 6 is delivered, so it can no longer be changed.'),
    new_alteration: allowed,
  },
};
const STITCHING = {
  ...DELIVERED,
  order_id: 12,
  status: 'stitching',
  payment_status: 'advance',
  delivery_date: '2026-12-20',
  actions: {
    change_payment: allowed,
    edit: allowed,
    cancel: locked("Order 12 can't be cancelled because cutting has already started."),
    deliver: locked("Order 12 can't be delivered yet: the payment isn't marked as paid."),
    new_alteration: locked('Only delivered orders can be altered. Order 12 is still stitching.'),
  },
};

const TYPES = [{ garment_type_id: 2, type_name: 'Kurta', measurement_count: 0, option_count: 0 }];

// A fake API. Returns the POST bodies sent. After a booking, the
// customer's profile lists the new order.
function fakeApi({ onPost = () => json(201, { order_id: 31 }) } = {}) {
  const posts = [];
  const booked = {};
  mockFetch(async (url, options) => {
    if (url === '/api/health') return healthy();
    if (url === '/api/orders' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      posts.push(body);
      const reply = await onPost(body);
      if (reply.status === 201) {
        booked[body.customer_id] = {
          order_id: 31,
          order_type: body.original_order_id ? 'alteration' : 'new',
          order_date: body.order_date,
          delivery_date: body.delivery_date,
          status: 'booked',
          payment_status: body.payment_status,
          total_price: body.total_price,
          number_of_garments: body.garments.length,
        };
      }
      return reply;
    }
    const order = { '/api/orders/6': DELIVERED, '/api/orders/12': STITCHING }[url];
    if (order) return json(200, order);
    if (url.startsWith('/api/orders/')) return json(404, { error: 'Order not found.' });
    const person = { '/api/customers/4': BILAL, '/api/customers/9': KAMRAN }[url];
    if (person) return json(200, { ...person, orders: booked[person.customer_id] ? [booked[person.customer_id]] : [] });
    if (url.startsWith('/api/customers/')) return json(404, { error: 'Customer not found.' });
    if (url === '/api/garment-types') return json(200, TYPES);
    if (url === '/api/garment-types/2') return json(200, { ...TYPES[0], measurements: [], categories: [] });
    return json(404, { error: 'Not found.' });
  });
  return { posts };
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const typeIn = async (element, text) => {
  await userEvent.clear(element);
  await userEvent.type(element, text);
};
const setDate = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function openForm(path = '/orders/new?customer=4&original=6') {
  renderAt(path);
  await screen.findByRole('group', { name: 'Garment 1' });
}

async function fillAlteration() {
  const fabric = screen.getByRole('group', { name: 'Fabric 1' });
  await typeIn(within(fabric).getByLabelText('Type'), 'Lawn');
  await typeIn(within(fabric).getByLabelText('Colour'), 'White');
  const garment = screen.getByRole('group', { name: 'Garment 1' });
  await userEvent.selectOptions(within(garment).getByLabelText('Garment type'), 'Kurta');
  await userEvent.type(within(garment).getByLabelText('Notes (optional)'), 'Take in the sleeves');
  setDate('Order date', '2026-12-07');
  setDate('Delivery date', '2026-12-10');
  await typeIn(screen.getByLabelText('Price (Rs)'), '800');
}

describe('New alteration on the order page', () => {
  it('a delivered order has New alteration, which opens the form with the customer and the original order', async () => {
    fakeApi();
    renderAt('/orders/6');
    const section = await screen.findByRole('region', { name: 'Alterations' });
    const button = within(section).getByRole('link', { name: '+ New alteration' });
    expect(button).toHaveAttribute('href', '/orders/new?customer=4&original=6');

    await userEvent.click(button);
    expect(await screen.findByRole('heading', { level: 1, name: 'New alteration' })).toBeInTheDocument();
    const lead = screen.getByText(/^For/);
    expect(lead).toHaveTextContent('For Bilal Ahmed · Alteration of Order 6, delivered 4 Dec 2026');
    expect(within(lead).getByRole('link', { name: 'Bilal Ahmed' })).toHaveAttribute('href', '/customers/4');
    expect(within(lead).getByRole('link', { name: 'Order 6' })).toHaveAttribute('href', '/orders/6');
    // The customer and the original are fixed: there is no way to choose others.
    expect(screen.queryByRole('link', { name: 'Choose another customer' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Book alteration' })).toBeInTheDocument();
  });

  it('an order that is not delivered has no New alteration', async () => {
    fakeApi();
    renderAt('/orders/12');
    await screen.findByRole('heading', { level: 1, name: 'Order 12' });
    expect(screen.queryByRole('link', { name: '+ New alteration' })).not.toBeInTheDocument();
  });

  it('a delivered order the API says no to has no New alteration either', async () => {
    fakeApi();
    DELIVERED.actions.new_alteration = locked('Not for this test.');
    try {
      renderAt('/orders/6');
      await screen.findByRole('region', { name: 'Alterations' });
      expect(screen.queryByRole('link', { name: '+ New alteration' })).not.toBeInTheDocument();
    } finally {
      DELIVERED.actions.new_alteration = allowed;
    }
  });
});

describe('the alteration form', () => {
  it('books the alteration with its own dates, price and payment; the profile lists it as an alteration', async () => {
    const { posts } = fakeApi();
    await openForm();
    await fillAlteration();
    await userEvent.selectOptions(screen.getByLabelText('Payment'), 'Unpaid');
    await userEvent.click(screen.getByRole('button', { name: 'Book alteration' }));

    expect(await screen.findByText('Order 31 booked.')).toBeInTheDocument();
    expect(posts).toEqual([
      {
        customer_id: 4,
        original_order_id: 6,
        order_date: '2026-12-07',
        delivery_date: '2026-12-10',
        total_price: 800,
        payment_status: 'unpaid',
        fabrics: [{ fabric_type: 'Lawn', color: 'White' }],
        garments: [{ garment_type_id: 2, fabric_index: 0, option_ids: [], notes: 'Take in the sleeves' }],
      },
    ]);
    const orders = screen.getByRole('region', { name: 'Orders' });
    expect(within(orders).getByText('Order 31 (alteration)')).toBeInTheDocument();
  });

  it("the API's refusal is shown in its words, and nothing is booked", async () => {
    fakeApi({
      onPost: () => json(409, { error: 'Only delivered orders can be altered. Order 6 is still ready.' }),
    });
    await openForm();
    await fillAlteration();
    await userEvent.click(screen.getByRole('button', { name: 'Book alteration' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only delivered orders can be altered. Order 6 is still ready.',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'New alteration' })).toBeInTheDocument();
  });

  it('Cancel goes back to the original order and books nothing', async () => {
    const { posts } = fakeApi();
    await openForm();
    await fillAlteration();
    await userEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Order 6' })).toBeInTheDocument();
    expect(posts).toEqual([]);
  });

  it('an order that is not delivered, or of another customer, is refused with the reason and no form', async () => {
    fakeApi();
    const { unmount } = renderAt('/orders/new?customer=4&original=12');
    expect(await screen.findByText("This order can't be altered")).toBeInTheDocument();
    expect(screen.getByText('Only delivered orders can be altered. Order 12 is still stitching.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Order 12' })).toHaveAttribute('href', '/orders/12');
    expect(screen.queryByRole('button', { name: 'Book alteration' })).not.toBeInTheDocument();
    unmount();

    renderAt('/orders/new?customer=9&original=6');
    expect(
      await screen.findByText("Order 6 belongs to a different customer, so it can't be altered for this one."),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Book alteration' })).not.toBeInTheDocument();
  });

  it('an unknown original order shows "Order not found"', async () => {
    fakeApi();
    renderAt('/orders/new?customer=4&original=999');
    expect(await screen.findByRole('heading', { level: 1, name: 'Order not found' })).toBeInTheDocument();
    expect(screen.getByText('There is no order 999.')).toBeInTheDocument();
  });
});
