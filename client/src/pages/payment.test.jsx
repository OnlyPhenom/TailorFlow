// US-6.6: change an order's payment status on its page. The API is
// replaced with fake replies.

import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const allowed = { allowed: true };
const locked = (reason) => ({ allowed: false, reason });

const OPEN = {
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
  number_of_garments: 1,
  total_price: 4500,
  status: 'ready',
  payment_status: 'advance',
  fabrics: [],
  garments: [],
  alterations: [],
  actions: {
    change_payment: allowed,
    edit: allowed,
    cancel: locked("Order 12 can't be cancelled because cutting has already started."),
    deliver: locked("Order 12 can't be delivered yet: the payment isn't marked as paid."),
    new_alteration: locked('Only delivered orders can be altered. Order 12 is still ready.'),
  },
};
const closed = (status) => ({
  ...OPEN,
  order_id: 13,
  status,
  payment_status: 'paid',
  actions: Object.fromEntries(
    ['change_payment', 'edit', 'cancel', 'deliver', 'new_alteration'].map((name) => [
      name,
      locked(`Order 13 is ${status}, so it can no longer be changed.`),
    ]),
  ),
});

// A fake API for one order. PATCH is answered by `onPatch(body)`; a
// successful one changes what the next GET sees. Returns the PATCH bodies
// and the GETs.
function fakeApi(order, { onPatch = () => json(200, {}), others = {} } = {}) {
  let current = order;
  const patches = [];
  const loads = [];
  mockFetch(async (url, options) => {
    if (url === '/api/health') return healthy();
    if (others[url]) return json(200, others[url]);
    if (url !== `/api/orders/${order.order_id}`) return json(404, { error: 'Not found.' });
    if (options.method === 'PATCH') {
      const body = JSON.parse(options.body);
      patches.push(body);
      const reply = await onPatch(body);
      if (reply.status === 200) {
        current = {
          ...current,
          payment_status: body.payment_status,
          actions: {
            ...current.actions,
            deliver: body.payment_status === 'paid' ? allowed : current.actions.deliver,
          },
        };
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

// The Payment line of the order's details.
const paymentLine = () => screen.getByText('Payment', { selector: 'dt' }).nextElementSibling;

async function openChange(order = OPEN) {
  renderAt(`/orders/${order.order_id}`);
  await userEvent.click(await screen.findByRole('button', { name: 'Change payment' }));
}

describe('change payment', () => {
  it('an open order can be set to another payment, which shows straight away', async () => {
    const { patches, loads } = fakeApi(OPEN, { onPatch: () => json(200, { order_id: 12, payment_status: 'paid' }) });
    await openChange();

    const select = within(paymentLine()).getByRole('combobox', { name: 'New payment' });
    expect(select).toHaveDisplayValue('Advance paid');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Unpaid', 'Advance paid', 'Paid']);
    await userEvent.selectOptions(select, 'Paid');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Payment changed to Paid.');
    expect(patches).toEqual([{ payment_status: 'paid' }]);
    // The order is loaded again, so the page shows the new payment.
    expect(loads).toEqual(['/api/orders/12', '/api/orders/12']);
    await within(paymentLine()).findByText(/^Paid/);
    expect(paymentLine()).toHaveTextContent('Paid Change payment');
    expect(within(paymentLine()).queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('a delivered or cancelled order has no Change payment', async () => {
    for (const status of ['delivered', 'cancelled']) {
      fakeApi(closed(status));
      const { unmount } = renderAt('/orders/13');
      await screen.findByRole('heading', { level: 1, name: 'Order 13' });
      expect(paymentLine()).toHaveTextContent(/^Paid$/);
      expect(screen.queryByRole('button', { name: 'Change payment' })).not.toBeInTheDocument();
      unmount();
    }
  });

  it('saving the same payment, or Cancel, sends nothing and closes the choice', async () => {
    const { patches } = fakeApi(OPEN);
    await openChange();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(within(paymentLine()).queryByRole('combobox')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Change payment' }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'New payment' }), 'Unpaid');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(paymentLine()).toHaveTextContent('Advance paid Change payment');
    // Opened again, it starts from the order's payment, not the one left behind.
    await userEvent.click(screen.getByRole('button', { name: 'Change payment' }));
    expect(screen.getByRole('combobox', { name: 'New payment' })).toHaveDisplayValue('Advance paid');
    expect(patches).toEqual([]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it("the API's refusal is shown in its words, and the payment stays as it was", async () => {
    const { patches } = fakeApi(OPEN, {
      onPatch: () => json(409, { error: 'Order 12 is delivered, so it can no longer be changed.' }),
    });
    await openChange();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'New payment' }), 'Paid');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Order 12 is delivered, so it can no longer be changed.');
    expect(screen.getByRole('combobox', { name: 'New payment' })).toHaveDisplayValue('Paid');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(patches).toHaveLength(1);
  });

  it('clicking Save twice sends one request', async () => {
    let answer;
    const { patches } = fakeApi(OPEN, { onPatch: () => new Promise((resolve) => (answer = resolve)) });
    await openChange();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'New payment' }), 'Unpaid');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Saving…' }));
    expect(patches).toHaveLength(1);
    answer(json(200, { order_id: 12, payment_status: 'unpaid' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Payment changed to Unpaid.');
  });

  it('two submits in the same moment (Enter pressed twice) send one request', async () => {
    let answer;
    const { patches } = fakeApi(OPEN, { onPatch: () => new Promise((resolve) => (answer = resolve)) });
    await openChange();
    const select = screen.getByRole('combobox', { name: 'New payment' });
    await userEvent.selectOptions(select, 'Paid');
    fireEvent.submit(select.closest('form'));
    fireEvent.submit(select.closest('form'));
    expect(patches).toHaveLength(1);
    answer(json(200, { order_id: 12, payment_status: 'paid' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Payment changed to Paid.');
  });

  it('the notice is only for the order it was made on', async () => {
    const alteration = { ...OPEN, order_type: 'alteration', original_order_id: 13 };
    fakeApi(alteration, {
      onPatch: () => json(200, { order_id: 12, payment_status: 'paid' }),
      others: { '/api/orders/13': closed('delivered') },
    });
    await openChange(alteration);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'New payment' }), 'Paid');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Payment changed to Paid.');

    await userEvent.click(screen.getByRole('link', { name: 'Order 13' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Order 13' })).toBeInTheDocument();
    expect(screen.queryByText('Payment changed to Paid.')).not.toBeInTheDocument();
  });
});
