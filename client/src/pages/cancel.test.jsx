// US-6.7: cancel an order on its page. The API is replaced with fake
// replies.

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const allowed = { allowed: true };
const locked = (reason) => ({ allowed: false, reason });
const closedActions = (n, status) =>
  Object.fromEntries(
    ['change_payment', 'edit', 'cancel', 'deliver', 'new_alteration'].map((name) => [
      name,
      locked(`Order ${n} is ${status}, so it can no longer be changed.`),
    ]),
  );

const BOOKED = {
  order_id: 10,
  order_type: 'new',
  original_order_id: null,
  customer_id: 4,
  customer_name: 'Bilal Ahmed',
  main_account_id: null,
  main_account_name: null,
  phone: '03214567890',
  address: 'House 12, Model Town',
  order_date: '2026-12-05',
  delivery_date: '2026-12-12',
  days_left: 5,
  overdue: false,
  number_of_garments: 1,
  total_price: 4500,
  status: 'booked',
  payment_status: 'advance',
  fabrics: [],
  garments: [],
  alterations: [],
  actions: {
    change_payment: allowed,
    edit: allowed,
    cancel: allowed,
    deliver: locked("Order 10 can't be delivered until every garment is completed."),
    new_alteration: locked('Only delivered orders can be altered. Order 10 is still booked.'),
  },
};

// A fake API for one order. PATCH is answered by `onPatch(body)`; a
// successful one cancels the order for the next GET. Returns the PATCH
// bodies and the GETs.
function fakeApi(order, { onPatch = () => json(200, { order_id: order.order_id, status: 'cancelled' }) } = {}) {
  let current = order;
  const patches = [];
  const loads = [];
  mockFetch(async (url, options) => {
    if (url === '/api/health') return healthy();
    if (url !== `/api/orders/${order.order_id}`) return json(404, { error: 'Not found.' });
    if (options.method === 'PATCH') {
      const body = JSON.parse(options.body);
      patches.push(body);
      const reply = await onPatch(body);
      if (reply.status === 200) {
        current = { ...current, status: 'cancelled', actions: closedActions(order.order_id, 'cancelled') };
      }
      return reply;
    }
    loads.push(url);
    return json(200, current);
  });
  return { patches, loads };
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

async function openConfirm(order = BOOKED) {
  renderAt(`/orders/${order.order_id}`);
  await userEvent.click(await screen.findByRole('button', { name: 'Cancel order' }));
}

describe('cancel order', () => {
  it('asks first, then cancels the order, which shows straight away', async () => {
    const { patches, loads } = fakeApi(BOOKED);
    await openConfirm();

    // Nothing is sent until it's confirmed.
    expect(patches).toEqual([]);
    const question = screen.getByRole('group', { name: /Cancel order 10\?/ });
    expect(question).toHaveTextContent('Cancel order 10? A cancelled order can no longer be changed.');
    expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, cancel order' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Order 10 cancelled.');
    expect(patches).toEqual([{ status: 'cancelled' }]);
    // The order is loaded again: it shows as cancelled, with nothing left to do.
    expect(loads).toEqual(['/api/orders/10', '/api/orders/10']);
    expect(await screen.findByText('Cancelled', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /Cancel order/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change payment' })).not.toBeInTheDocument();
  });

  it('Keep order closes the question and sends nothing', async () => {
    const { patches } = fakeApi(BOOKED);
    await openConfirm();
    await userEvent.click(screen.getByRole('button', { name: 'Keep order' }));
    expect(screen.queryByRole('group', { name: /Cancel order/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeInTheDocument();
    expect(patches).toEqual([]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('is only offered while the order is booked', async () => {
    const started = (status) => ({
      ...BOOKED,
      status,
      actions: {
        ...BOOKED.actions,
        cancel: locked("Order 10 can't be cancelled because cutting has already started."),
      },
    });
    const orders = [
      started('cutting'),
      started('stitching'),
      started('ready'),
      { ...BOOKED, status: 'delivered', actions: closedActions(10, 'delivered') },
      { ...BOOKED, status: 'cancelled', actions: closedActions(10, 'cancelled') },
    ];
    for (const order of orders) {
      fakeApi(order);
      const { unmount } = renderAt('/orders/10');
      await screen.findByRole('heading', { level: 1, name: 'Order 10' });
      expect(screen.queryByRole('button', { name: 'Cancel order' }), order.status).not.toBeInTheDocument();
      unmount();
    }
  });

  it("if cutting started since the page loaded, the API's refusal is shown in its words", async () => {
    const refusal = "Order 10 can't be cancelled because cutting has already started.";
    const { patches } = fakeApi(BOOKED, { onPatch: () => json(409, { error: refusal }) });
    await openConfirm();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, cancel order' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(refusal);
    // The question stays, so it can be closed with Keep order.
    expect(screen.getByRole('button', { name: 'Yes, cancel order' })).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(patches).toHaveLength(1);

    // Asking again starts without the old error.
    await userEvent.click(screen.getByRole('button', { name: 'Keep order' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('clicking Yes twice sends one request', async () => {
    let answer;
    const { patches } = fakeApi(BOOKED, { onPatch: () => new Promise((resolve) => (answer = resolve)) });
    await openConfirm();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, cancel order' }));
    expect(screen.getByRole('button', { name: 'Cancelling…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Keep order' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelling…' }));
    expect(patches).toHaveLength(1);
    answer(json(200, { order_id: 10, status: 'cancelled' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Order 10 cancelled.');
  });

  it('two clicks in the same moment send one request', async () => {
    let answer;
    const { patches } = fakeApi(BOOKED, { onPatch: () => new Promise((resolve) => (answer = resolve)) });
    await openConfirm();
    const yes = screen.getByRole('button', { name: 'Yes, cancel order' });
    fireEvent.click(yes);
    fireEvent.click(yes);
    expect(patches).toHaveLength(1);
    answer(json(200, { order_id: 10, status: 'cancelled' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Order 10 cancelled.');
  });
});
