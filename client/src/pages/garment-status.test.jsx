// US-7.2: change a garment's status on the order page, and see the order's
// status follow. The API is replaced with fake replies.

import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const allowed = { allowed: true };
const locked = (reason) => ({ allowed: false, reason });

const garment = (n, extra = {}) => ({
  garment_id: 40 + n,
  garment_type_id: 2,
  type_name: 'Kurta',
  fabric_id: 21,
  fabric_type: 'Lawn',
  color: 'White',
  worker_id: 7,
  worker_name: 'Imran',
  worker_role: 'stitcher',
  status: 'not_started',
  notes: null,
  options: '',
  ...extra,
});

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
  number_of_garments: 2,
  total_price: 4500,
  status: 'booked',
  payment_status: 'paid',
  fabrics: [{ fabric_id: 21, fabric_type: 'Lawn', color: 'White' }],
  garments: [garment(1), garment(2)],
  alterations: [],
  actions: {
    change_payment: allowed,
    edit: allowed,
    cancel: allowed,
    deliver: locked("Order 12 can't be delivered yet: 2 of 2 garments are not completed yet."),
    assign_workers: allowed,
    change_garment_status: allowed,
    new_alteration: locked('Only delivered orders can be altered. Order 12 is still booked.'),
  },
};

// The order's status from its garments, as the database works it out.
function derive(garments) {
  if (garments.every((g) => g.status === 'completed')) return 'ready';
  if (garments.some((g) => g.status === 'stitching' || g.status === 'completed')) return 'stitching';
  if (garments.some((g) => g.status === 'cutting')) return 'cutting';
  return 'booked';
}

// A fake API for one order. PATCH on a garment is answered by
// `onPatch(garmentId, body)`, or else saved, with the order's status
// following (and, once ready, delivering allowed); the next GET of the
// order sees it. Returns the PATCHes.
function fakeApi(order, { onPatch } = {}) {
  let current = order;
  const patches = [];
  mockFetch(async (url, options) => {
    if (url === '/api/health') return healthy();
    const match = url.match(/^\/api\/garments\/(\d+)$/);
    if (match && options.method === 'PATCH') {
      const garmentId = Number(match[1]);
      const body = JSON.parse(options.body);
      patches.push([garmentId, body]);
      if (onPatch) return onPatch(garmentId, body);
      const garments = current.garments.map((g) => (g.garment_id === garmentId ? { ...g, status: body.status } : g));
      const status = derive(garments);
      // The order is paid, so once it's ready the API allows delivering it.
      const actions = status === 'ready' ? { ...current.actions, deliver: allowed } : current.actions;
      current = { ...current, garments, status, actions };
      return json(200, { garment_id: garmentId, status: body.status, order_id: current.order_id, order_status: current.status });
    }
    if (url === `/api/orders/${order.order_id}`) return json(200, current);
    return json(404, { error: 'Not found.' });
  });
  return { patches };
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const garmentCard = (n) => screen.getByText(new RegExp(`^Garment ${n}: `)).closest('li');
// The order's own status, next to its heading.
const orderBadge = () => document.querySelector('.order-badges .badge');
const badgeOf = (n) => within(garmentCard(n)).getByText(/^Garment \d+: /).nextElementSibling;

async function openPage(order = OPEN) {
  renderAt(`/orders/${order.order_id}`);
  await screen.findByRole('heading', { level: 1, name: 'Order 12' });
}

async function change(n, label) {
  await userEvent.click(within(garmentCard(n)).getByRole('button', { name: 'Change status' }));
  const select = within(garmentCard(n)).getByRole('combobox', { name: `Status of garment ${n}` });
  await userEvent.selectOptions(select, label);
  await userEvent.click(within(garmentCard(n)).getByRole('button', { name: 'Save' }));
}

describe('change a garment status', () => {
  it('offers the four statuses, starting at the current one', async () => {
    fakeApi({ ...OPEN, status: 'stitching', garments: [garment(1), garment(2, { status: 'stitching' })] });
    await openPage();
    await userEvent.click(within(garmentCard(1)).getByRole('button', { name: 'Change status' }));
    const select = within(garmentCard(1)).getByRole('combobox', { name: 'Status of garment 1' });
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Not started',
      'Cutting',
      'Stitching',
      'Completed',
    ]);
    expect(select).toHaveDisplayValue('Not started');
    // While it's open, its button gives way to Save and Cancel.
    expect(within(garmentCard(1)).queryByRole('button', { name: 'Change status' })).not.toBeInTheDocument();
    // Only this garment's choice is open.
    expect(within(garmentCard(2)).queryByRole('combobox')).not.toBeInTheDocument();
    await userEvent.click(within(garmentCard(2)).getByRole('button', { name: 'Change status' }));
    expect(within(garmentCard(2)).getByRole('combobox', { name: 'Status of garment 2' })).toHaveDisplayValue('Stitching');
  });

  it('the order follows its garments, and is ready only when every garment is completed', async () => {
    const { patches } = fakeApi(OPEN);
    await openPage();

    await change(1, 'Cutting');
    expect(await screen.findByRole('status')).toHaveTextContent('Garment 1 is now Cutting. Order 12 is now Cutting.');
    await within(garmentCard(1)).findByText('Cutting', { selector: '.badge' });
    expect(orderBadge()).toHaveTextContent('Cutting');

    await change(1, 'Completed');
    expect(await screen.findByRole('status')).toHaveTextContent('Garment 1 is now Completed. Order 12 is now Stitching.');
    await within(garmentCard(1)).findByText('Completed', { selector: '.badge' });
    expect(orderBadge()).toHaveTextContent('Stitching');

    // The order doesn't move, so the notice says only the garment.
    await change(2, 'Stitching');
    expect(await screen.findByRole('status')).toHaveTextContent(/^Garment 2 is now Stitching\.$/);

    await change(2, 'Completed');
    expect(await screen.findByRole('status')).toHaveTextContent('Garment 2 is now Completed. Order 12 is now Ready.');
    await within(garmentCard(2)).findByText('Completed', { selector: '.badge' });
    expect(orderBadge()).toHaveTextContent('Ready');
    // A ready, paid order can now be delivered.
    expect(screen.getByRole('button', { name: 'Mark as delivered' })).toBeInTheDocument();
    expect(patches).toEqual([
      [41, { status: 'cutting' }],
      [41, { status: 'completed' }],
      [42, { status: 'stitching' }],
      [42, { status: 'completed' }],
    ]);
  });

  it('a garment without a worker has no Change status, and says to assign one first', async () => {
    fakeApi({ ...OPEN, garments: [garment(1, { worker_id: null, worker_name: null, worker_role: null }), garment(2)] });
    await openPage();
    expect(within(garmentCard(1)).queryByRole('button', { name: 'Change status' })).not.toBeInTheDocument();
    expect(within(garmentCard(1)).getByText('Assign a worker before work starts.')).toBeInTheDocument();
    expect(within(garmentCard(2)).getByRole('button', { name: 'Change status' })).toBeInTheDocument();
    expect(within(garmentCard(2)).queryByText('Assign a worker before work starts.')).not.toBeInTheDocument();
  });

  it('the same status, or Cancel, sends nothing', async () => {
    const { patches } = fakeApi(OPEN);
    await openPage();
    await userEvent.click(within(garmentCard(1)).getByRole('button', { name: 'Change status' }));
    await userEvent.click(within(garmentCard(1)).getByRole('button', { name: 'Save' }));
    expect(within(garmentCard(1)).queryByRole('combobox')).not.toBeInTheDocument();

    await userEvent.click(within(garmentCard(1)).getByRole('button', { name: 'Change status' }));
    await userEvent.selectOptions(within(garmentCard(1)).getByRole('combobox'), 'Stitching');
    await userEvent.click(within(garmentCard(1)).getByRole('button', { name: 'Cancel' }));
    expect(within(garmentCard(1)).queryByRole('combobox')).not.toBeInTheDocument();
    expect(badgeOf(1)).toHaveTextContent('Not started');
    expect(patches).toEqual([]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it("the API's refusal is shown in its words, and the choice stays open", async () => {
    const refusal = 'Assign a worker to garment 41 before starting work on it.';
    const { patches } = fakeApi(OPEN, { onPatch: () => json(409, { error: refusal }) });
    await openPage();
    await change(1, 'Cutting');
    expect(await screen.findByRole('alert')).toHaveTextContent(refusal);
    expect(within(garmentCard(1)).getByRole('combobox')).toHaveDisplayValue('Cutting');
    expect(badgeOf(1)).toHaveTextContent('Not started');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(patches).toHaveLength(1);
  });

  it('a delivered or cancelled order has no Change status and no note', async () => {
    for (const status of ['delivered', 'cancelled']) {
      const reason = `Order 12 is ${status}, so its garments can no longer be changed.`;
      fakeApi({
        ...OPEN,
        status,
        garments: [garment(1, { status: 'completed' }), garment(2, { worker_id: null, worker_name: null, worker_role: null })],
        actions: { ...OPEN.actions, assign_workers: locked(reason), change_garment_status: locked(reason) },
      });
      const { unmount } = renderAt('/orders/12');
      await screen.findByRole('heading', { level: 1, name: 'Order 12' });
      expect(screen.queryByRole('button', { name: 'Change status' })).not.toBeInTheDocument();
      expect(screen.queryByText('Assign a worker before work starts.')).not.toBeInTheDocument();
      unmount();
    }
  });

  it('while saving, Save and Cancel are disabled, and Enter pressed twice sends one request', async () => {
    let answer;
    const { patches } = fakeApi(OPEN, { onPatch: () => new Promise((resolve) => (answer = resolve)) });
    await openPage();
    await userEvent.click(within(garmentCard(1)).getByRole('button', { name: 'Change status' }));
    const select = within(garmentCard(1)).getByRole('combobox');
    await userEvent.selectOptions(select, 'Cutting');
    fireEvent.submit(select.closest('form'));
    fireEvent.submit(select.closest('form'));
    expect(patches).toHaveLength(1);
    expect(within(garmentCard(1)).getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(within(garmentCard(1)).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    answer(json(200, { garment_id: 41, status: 'cutting', order_id: 12, order_status: 'cutting' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Garment 1 is now Cutting. Order 12 is now Cutting.');
  });
});
