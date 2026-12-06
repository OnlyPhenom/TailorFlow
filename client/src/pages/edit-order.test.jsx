// US-6.9: change an open order's delivery date and price on its page. The
// API is replaced with fake replies.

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
  status: 'stitching',
  payment_status: 'advance',
  fabrics: [],
  garments: [],
  alterations: [],
  actions: {
    change_payment: allowed,
    edit: allowed,
    cancel: locked("Order 12 can't be cancelled because cutting has already started."),
    deliver: locked("Order 12 can't be delivered yet: 1 of 1 garment is not completed yet."),
    new_alteration: locked('Only delivered orders can be altered. Order 12 is still stitching.'),
  },
};

// A fake API for one order. PATCH is answered by `onPatch(body)`; a
// successful one changes what the next GET sees. Returns the PATCH bodies
// and the GETs.
function fakeApi(order, { onPatch = (body) => json(200, { order_id: order.order_id, ...body }) } = {}) {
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
      if (reply.status === 200) current = { ...current, ...body };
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

const detail = (name) => screen.getByText(name, { selector: 'dt' }).nextElementSibling;

async function openEdit(order = OPEN) {
  renderAt(`/orders/${order.order_id}`);
  await userEvent.click(await screen.findByRole('button', { name: 'Edit date and price' }));
  return screen.getByRole('form', { name: `Edit the date and price of order ${order.order_id}` });
}

async function type(label, value) {
  const input = screen.getByLabelText(label);
  await userEvent.clear(input);
  if (value) await userEvent.type(input, value);
}

describe('edit date and price', () => {
  it('opens with the current date and price, and saves the new ones, which show straight away', async () => {
    const { patches, loads } = fakeApi(OPEN);
    const form = await openEdit();
    expect(within(form).getByLabelText('Delivery date')).toHaveValue('2026-12-10');
    // The date picker can't go before the order date.
    expect(within(form).getByLabelText('Delivery date')).toHaveAttribute('min', '2026-11-29');
    expect(within(form).getByLabelText('Price (Rs)')).toHaveValue('4500');

    fireEvent.change(screen.getByLabelText('Delivery date'), { target: { value: '2026-12-15' } });
    await type('Price (Rs)', '5200');
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Changed the delivery date to 15 Dec 2026 and price to Rs 5,200.');
    expect(patches).toEqual([{ delivery_date: '2026-12-15', total_price: 5200 }]);
    expect(loads).toEqual(['/api/orders/12', '/api/orders/12']);
    await within(detail('Price')).findByText('Rs 5,200');
    expect(detail('Delivery')).toHaveTextContent('15 Dec 2026');
    expect(screen.queryByRole('form', { name: /Edit the date and price/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit date and price' })).toBeInTheDocument();
  });

  it('sends only what changed', async () => {
    const { patches } = fakeApi(OPEN);
    await openEdit();
    await type('Price (Rs)', '0');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Changed the price to Rs 0.');

    await userEvent.click(screen.getByRole('button', { name: 'Edit date and price' }));
    fireEvent.change(screen.getByLabelText('Delivery date'), { target: { value: '2026-11-29' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Changed the delivery date to 29 Nov 2026.');
    expect(patches).toEqual([{ total_price: 0 }, { delivery_date: '2026-11-29' }]);
  });

  it("a delivery date before the order date, or a wrong price, is shown at the field and nothing is sent", async () => {
    const { patches } = fakeApi(OPEN);
    await openEdit();
    fireEvent.change(screen.getByLabelText('Delivery date'), { target: { value: '2026-11-28' } });
    await type('Price (Rs)', '-50');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByLabelText('Delivery date')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Delivery date')).toHaveAccessibleDescription(
      'The delivery date must be on or after the order date.',
    );
    expect(screen.getByLabelText('Price (Rs)')).toHaveAccessibleDescription("The price can't be negative.");

    fireEvent.change(screen.getByLabelText('Delivery date'), { target: { value: '' } });
    for (const [typed, message] of [
      ['', 'Enter the price.'],
      ['4,500', 'The price must be a number, like 4500.'],
      ['12.345', 'The price can have at most 2 decimal places.'],
    ]) {
      await type('Price (Rs)', typed);
      await userEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(screen.getByLabelText('Delivery date')).toHaveAccessibleDescription('Delivery date is required.');
      expect(screen.getByLabelText('Price (Rs)')).toHaveAccessibleDescription(message);
    }
    expect(patches).toEqual([]);

    // Fixed, the errors go and it's sent.
    fireEvent.change(screen.getByLabelText('Delivery date'), { target: { value: '2026-12-20' } });
    await type('Price (Rs)', '4500.50');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Changed the delivery date to 20 Dec 2026 and price to Rs 4,500.50.',
    );
    expect(patches).toEqual([{ delivery_date: '2026-12-20', total_price: 4500.5 }]);
  });

  it('with nothing changed, or Cancel, nothing is sent, and it opens again from the order', async () => {
    const { patches } = fakeApi(OPEN);
    await openEdit();
    // The same price typed another way is no change.
    await type('Price (Rs)', '4500.00');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.queryByRole('form', { name: /Edit the date and price/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Edit date and price' }));
    await type('Price (Rs)', '999');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form', { name: /Edit the date and price/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Edit date and price' }));
    expect(screen.getByLabelText('Price (Rs)')).toHaveValue('4500');
    expect(patches).toEqual([]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it("the API's refusal is shown in its words, and the form stays open", async () => {
    const refusal = 'Order 12 is delivered, so it can no longer be changed.';
    const { patches } = fakeApi(OPEN, { onPatch: () => json(409, { error: refusal }) });
    await openEdit();
    await type('Price (Rs)', '5000');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(refusal);
    expect(screen.getByLabelText('Price (Rs)')).toHaveValue('5000');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(patches).toHaveLength(1);
  });

  it('is offered on open orders only', async () => {
    for (const status of ['delivered', 'cancelled']) {
      const reason = `Order 12 is ${status}, so it can no longer be changed.`;
      fakeApi({
        ...OPEN,
        status,
        actions: Object.fromEntries(Object.keys(OPEN.actions).map((name) => [name, locked(reason)])),
      });
      const { unmount } = renderAt('/orders/12');
      await screen.findByRole('heading', { level: 1, name: 'Order 12' });
      expect(screen.queryByRole('button', { name: 'Edit date and price' })).not.toBeInTheDocument();
      unmount();
    }
  });

  it('while saving, Save and Cancel are disabled, and Enter pressed twice sends one request', async () => {
    let answer;
    const { patches } = fakeApi(OPEN, { onPatch: () => new Promise((resolve) => (answer = resolve)) });
    const form = await openEdit();
    await type('Price (Rs)', '6000');
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(patches).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    answer(json(200, { order_id: 12, total_price: 6000 }));
    expect(await screen.findByRole('status')).toHaveTextContent('Changed the price to Rs 6,000.');
  });
});
