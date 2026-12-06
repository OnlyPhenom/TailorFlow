// US-6.8: deliver an order on its page. The API is replaced with fake
// replies.

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const allowed = { allowed: true };
const locked = (reason) => ({ allowed: false, reason });
const closedActions = (n, status) => ({
  ...Object.fromEntries(
    ['change_payment', 'edit', 'cancel', 'deliver'].map((name) => [
      name,
      locked(`Order ${n} is ${status}, so it can no longer be changed.`),
    ]),
  ),
  new_alteration: status === 'delivered' ? allowed : locked(`Only delivered orders can be altered. Order ${n} was cancelled.`),
});

const garment = (n, status) => ({
  garment_id: 40 + n,
  garment_type_id: 2,
  type_name: 'Kurta',
  fabric_id: 21,
  fabric_type: 'Lawn',
  color: 'White',
  worker_id: 7,
  worker_name: 'Rashid',
  worker_role: 'stitcher',
  status,
  notes: null,
  options: '',
});

const READY = {
  order_id: 12,
  order_type: 'new',
  original_order_id: null,
  customer_id: 4,
  customer_name: 'Bilal Ahmed',
  main_account_id: null,
  main_account_name: null,
  phone: '03214567890',
  address: 'House 12, Model Town',
  order_date: '2026-11-29',
  delivery_date: '2026-12-10',
  days_left: 3,
  overdue: false,
  number_of_garments: 3,
  total_price: 4500,
  status: 'ready',
  payment_status: 'paid',
  fabrics: [{ fabric_id: 21, fabric_type: 'Lawn', color: 'White' }],
  garments: [garment(1, 'completed'), garment(2, 'completed'), garment(3, 'completed')],
  alterations: [],
  actions: {
    change_payment: allowed,
    edit: allowed,
    cancel: locked("Order 12 can't be cancelled because cutting has already started."),
    deliver: allowed,
    new_alteration: locked('Only delivered orders can be altered. Order 12 is still ready.'),
  },
};

// A fake API for one order. PATCH is answered by `onPatch(body)`; a
// successful one delivers the order for the next GET. Returns the PATCH
// bodies and the GETs.
function fakeApi(order, { onPatch = () => json(200, { order_id: order.order_id, status: 'delivered' }) } = {}) {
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
        current = { ...current, status: body.status, actions: closedActions(order.order_id, body.status) };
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

async function openConfirm(order = READY) {
  renderAt(`/orders/${order.order_id}`);
  await userEvent.click(await screen.findByRole('button', { name: 'Mark as delivered' }));
}

const notReady = (status, reason, extra = {}) => ({
  ...READY,
  status,
  ...extra,
  actions: { ...READY.actions, deliver: locked(reason) },
});

describe('deliver order', () => {
  it('asks first, then delivers the whole order, which is then closed', async () => {
    const { patches, loads } = fakeApi(READY);
    await openConfirm();

    // Nothing is sent until it's confirmed.
    expect(patches).toEqual([]);
    expect(screen.getByRole('group', { name: /Deliver order 12\?/ })).toHaveTextContent(
      'Deliver order 12? All 3 garments are handed over together, and the order can no longer be changed.',
    );
    expect(screen.queryByRole('button', { name: 'Mark as delivered' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, mark delivered' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Order 12 delivered.');
    expect(patches).toEqual([{ status: 'delivered' }]);
    // The order is loaded again: it shows as delivered, with nothing left to change.
    expect(loads).toEqual(['/api/orders/12', '/api/orders/12']);
    expect(await screen.findByText('Delivered', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /Deliver order/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as delivered' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change payment' })).not.toBeInTheDocument();
    expect(screen.queryByText(/can't be delivered/)).not.toBeInTheDocument();
    // Now it can be altered.
    expect(screen.getByRole('link', { name: '+ New alteration' })).toBeInTheDocument();
  });

  it('a one-garment order says its garment is handed over', async () => {
    fakeApi({ ...READY, number_of_garments: 1, garments: [garment(1, 'completed')] });
    await openConfirm();
    expect(screen.getByRole('group', { name: /Deliver order 12\?/ })).toHaveTextContent(
      'Deliver order 12? Its garment is handed over, and the order can no longer be changed.',
    );
  });

  it("until it's ready and paid there is no Mark as delivered, and the page says what's missing", async () => {
    const orders = [
      notReady('ready', "Order 12 can't be delivered yet: the payment isn't marked as paid.", { payment_status: 'advance' }),
      notReady(
        'stitching',
        "Order 12 can't be delivered yet: 1 of 3 garments is not completed yet.",
        { garments: [garment(1, 'completed'), garment(2, 'stitching'), garment(3, 'completed')] },
      ),
      // A booked order can still be cancelled.
      {
        ...READY,
        status: 'booked',
        payment_status: 'unpaid',
        garments: [garment(1, 'not_started'), garment(2, 'not_started'), garment(3, 'not_started')],
        actions: {
          ...READY.actions,
          cancel: allowed,
          deliver: locked(
            "Order 12 can't be delivered yet: 3 of 3 garments are not completed yet, and the payment isn't marked as paid.",
          ),
        },
      },
    ];
    for (const order of orders) {
      fakeApi(order);
      const { unmount } = renderAt('/orders/12');
      await screen.findByRole('heading', { level: 1, name: 'Order 12' });
      expect(screen.queryByRole('button', { name: 'Mark as delivered' }), order.status).not.toBeInTheDocument();
      expect(screen.getByText(order.actions.deliver.reason)).toBeInTheDocument();
      expect(!!screen.queryByRole('button', { name: 'Cancel order' })).toBe(order.status === 'booked');
      unmount();
    }
  });

  it('a delivered or cancelled order has neither the button nor the note', async () => {
    for (const status of ['delivered', 'cancelled']) {
      fakeApi({ ...READY, status, actions: closedActions(12, status) });
      const { container, unmount } = renderAt('/orders/12');
      await screen.findByRole('heading', { level: 1, name: 'Order 12' });
      expect(screen.queryByRole('button', { name: 'Mark as delivered' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
      expect(screen.queryByText(/so it can no longer be changed/)).not.toBeInTheDocument();
      // Not even an empty space where the actions would be.
      expect(container.querySelector('.order-actions')).toBeNull();
      unmount();
    }
  });

  it('if the payment is changed while the question is open, the question goes away', async () => {
    let order = READY;
    mockFetch(async (url, options) => {
      if (url === '/api/health') return healthy();
      if (options.method === 'PATCH') {
        // Back to an advance: it can't be delivered any more.
        order = notReady('ready', "Order 12 can't be delivered yet: the payment isn't marked as paid.", {
          payment_status: 'advance',
        });
        return json(200, { order_id: 12, payment_status: 'advance' });
      }
      return json(200, order);
    });
    await openConfirm();
    await userEvent.click(screen.getByRole('button', { name: 'Change payment' }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'New payment' }), 'Advance paid');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Payment changed to Advance paid.');
    expect(await screen.findByText("Order 12 can't be delivered yet: the payment isn't marked as paid.")).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /Deliver order/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yes, mark delivered' })).not.toBeInTheDocument();
  });

  it('Not yet closes the question and sends nothing', async () => {
    const { patches } = fakeApi(READY);
    await openConfirm();
    await userEvent.click(screen.getByRole('button', { name: 'Not yet' }));
    expect(screen.queryByRole('group', { name: /Deliver order/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark as delivered' })).toBeInTheDocument();
    expect(patches).toEqual([]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it("if the order changed since the page loaded, the API's refusal is shown in its words", async () => {
    const refusal = "Order 12 can't be delivered yet: the payment isn't marked as paid.";
    const { patches } = fakeApi(READY, { onPatch: () => json(409, { error: refusal }) });
    await openConfirm();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, mark delivered' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(refusal);
    expect(screen.getByRole('button', { name: 'Yes, mark delivered' })).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(patches).toHaveLength(1);

    // Asking again starts without the old error.
    await userEvent.click(screen.getByRole('button', { name: 'Not yet' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mark as delivered' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('while saving both buttons are disabled, and two clicks send one request', async () => {
    let answer;
    const { patches } = fakeApi(READY, { onPatch: () => new Promise((resolve) => (answer = resolve)) });
    await openConfirm();
    const yes = screen.getByRole('button', { name: 'Yes, mark delivered' });
    fireEvent.click(yes);
    fireEvent.click(yes);
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Not yet' })).toBeDisabled();
    expect(patches).toHaveLength(1);
    answer(json(200, { order_id: 12, status: 'delivered' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Order 12 delivered.');
  });
});
