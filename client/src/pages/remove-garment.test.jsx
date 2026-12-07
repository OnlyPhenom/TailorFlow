// US-7.3: remove a garment that hasn't been started, from the order page.
// The API is replaced with fake replies.

import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const allowed = { allowed: true };
const locked = (reason) => ({ allowed: false, reason });
const LAST = locked('An order needs at least one garment. Cancel order 12 instead.');

const LAWN = { fabric_id: 21, fabric_type: 'Lawn', color: 'White' };
const COTTON = { fabric_id: 22, fabric_type: 'Cotton', color: 'Navy blue' };

const garment = (n, extra = {}) => ({
  garment_id: 40 + n,
  garment_type_id: 2,
  type_name: n === 3 ? 'Trouser' : 'Kurta',
  ...(n === 3 ? COTTON : LAWN),
  worker_id: null,
  worker_name: null,
  worker_role: null,
  status: 'not_started',
  notes: null,
  options: '',
  remove: allowed,
  ...extra,
});

// Garments 1 and 2 are Lawn; garment 3 is the only Cotton one.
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
  number_of_garments: 3,
  total_price: 4500,
  status: 'booked',
  payment_status: 'paid',
  fabrics: [LAWN, COTTON],
  garments: [garment(1), garment(2), garment(3)],
  alterations: [],
  actions: {
    change_payment: allowed,
    edit: allowed,
    cancel: allowed,
    deliver: locked("Order 12 can't be delivered yet: 3 of 3 garments are not completed yet."),
    assign_workers: allowed,
    change_garment_status: allowed,
    remove_garments: allowed,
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

// A fake API for one order. DELETE on a garment is answered by
// `onDelete(garmentId)`, or else the garment goes, the count and status
// follow, and the last one left can no longer be removed; the next GET of
// the order sees it. Returns the DELETEs.
function fakeApi(order, { onDelete } = {}) {
  let current = order;
  const deletes = [];
  mockFetch(async (url, options) => {
    if (url === '/api/health') return healthy();
    const match = url.match(/^\/api\/garments\/(\d+)$/);
    if (match && options.method === 'DELETE') {
      const garmentId = Number(match[1]);
      deletes.push(garmentId);
      if (onDelete) return onDelete(garmentId);
      let garments = current.garments.filter((g) => g.garment_id !== garmentId);
      if (garments.length === 1) garments = [{ ...garments[0], remove: LAST }];
      current = { ...current, garments, number_of_garments: garments.length, status: derive(garments) };
      return json(200, {
        garment_id: garmentId,
        order_id: current.order_id,
        order_status: current.status,
        number_of_garments: garments.length,
        fabric_removed: false,
      });
    }
    if (url === `/api/orders/${order.order_id}`) return json(200, current);
    return json(404, { error: 'Not found.' });
  });
  return { deletes };
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const garmentCard = (n) => screen.getByText(new RegExp(`^Garment ${n}: `)).closest('li');

async function openPage(order = OPEN) {
  fakeApi(order);
  renderAt(`/orders/${order.order_id}`);
  await screen.findByRole('heading', { level: 1, name: 'Order 12' });
}

async function askToRemove(n) {
  await userEvent.click(within(garmentCard(n)).getByRole('button', { name: 'Remove' }));
  return within(garmentCard(n)).getByRole('group');
}

describe('remove a garment', () => {
  it('asks first, saying what goes with it and that the price is kept; Keep garment sends nothing', async () => {
    const { deletes } = fakeApi(OPEN);
    renderAt('/orders/12');
    await screen.findByRole('heading', { level: 1, name: 'Order 12' });

    // Garment 2 shares its Lawn with garment 1, so the fabric stays.
    const shared = await askToRemove(2);
    expect(shared).toHaveAccessibleName(
      'Remove garment 2 (Kurta)? The price stays Rs 4,500; change it with Edit date and price if needed.',
    );
    await userEvent.click(within(shared).getByRole('button', { name: 'Keep garment' }));
    expect(within(garmentCard(2)).queryByRole('group')).not.toBeInTheDocument();
    expect(within(garmentCard(2)).getByRole('button', { name: 'Remove' })).toBeInTheDocument();

    // Garment 3 is the only one made from the Cotton.
    const alone = await askToRemove(3);
    expect(alone).toHaveTextContent('Its fabric (Cotton, Navy blue) goes with it.');
    // While asking, its Remove button gives way to the question.
    expect(within(garmentCard(3)).queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
    await userEvent.click(within(alone).getByRole('button', { name: 'Keep garment' }));
    expect(deletes).toEqual([]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('Yes removes it, and the garment count updates', async () => {
    const { deletes } = fakeApi(OPEN);
    renderAt('/orders/12');
    await screen.findByRole('heading', { level: 1, name: 'Order 12' });
    const box = await askToRemove(2);
    await userEvent.click(within(box).getByRole('button', { name: 'Yes, remove garment' }));

    expect(await screen.findByRole('status')).toHaveTextContent(/^Garment 2 \(Kurta\) removed\. Order 12 now has 2 garments\.$/);
    expect(await screen.findByRole('heading', { name: 'Garments (2)' })).toBeInTheDocument();
    expect(deletes).toEqual([42]);
    // The others are renumbered: what was garment 3 is now garment 2.
    expect(screen.getByText('Garment 1: Kurta')).toBeInTheDocument();
    expect(screen.getByText('Garment 2: Trouser')).toBeInTheDocument();
    expect(screen.queryByText(/^Garment 3: /)).not.toBeInTheDocument();
  });

  it('only garments not yet started can be removed', async () => {
    await openPage({
      ...OPEN,
      status: 'cutting',
      garments: [
        garment(1, { worker_id: 7, worker_name: 'Imran', worker_role: 'cutter', status: 'cutting', remove: locked('started') }),
        garment(2),
        garment(3, { worker_id: 7, worker_name: 'Imran', worker_role: 'cutter', status: 'completed', remove: locked('started') }),
      ],
    });
    expect(within(garmentCard(1)).queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
    expect(within(garmentCard(2)).getByRole('button', { name: 'Remove' })).toBeInTheDocument();
    expect(within(garmentCard(3)).queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
  });

  it("the order's last garment says to cancel the order instead, and nothing is sent", async () => {
    const { deletes } = fakeApi({ ...OPEN, number_of_garments: 1, fabrics: [LAWN], garments: [garment(1, { remove: LAST })] });
    renderAt('/orders/12');
    await screen.findByRole('heading', { level: 1, name: 'Order 12' });
    const box = await askToRemove(1);
    expect(box).toHaveAccessibleName('An order needs at least one garment. Cancel order 12 instead.');
    expect(within(box).queryByRole('button', { name: 'Yes, remove garment' })).not.toBeInTheDocument();
    await userEvent.click(within(box).getByRole('button', { name: 'Close' }));
    expect(within(garmentCard(1)).queryByRole('group')).not.toBeInTheDocument();
    expect(deletes).toEqual([]);
    // Cancel order is right there.
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeInTheDocument();
  });

  it('removing the only garment not started can make the order ready, and the notice says so', async () => {
    const done = { worker_id: 7, worker_name: 'Imran', worker_role: 'stitcher', status: 'completed', remove: locked('started') };
    fakeApi({ ...OPEN, status: 'stitching', garments: [garment(1, done), garment(2, done), garment(3)] });
    renderAt('/orders/12');
    await screen.findByRole('heading', { level: 1, name: 'Order 12' });
    const box = await askToRemove(3);
    await userEvent.click(within(box).getByRole('button', { name: 'Yes, remove garment' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Garment 3 (Trouser) removed. Order 12 now has 2 garments. It is now Ready.',
    );
  });

  it("the API's refusal is shown in its words, and the question stays", async () => {
    const refusal = "Garment 42 can't be removed because work on it has already started.";
    const { deletes } = fakeApi(OPEN, { onDelete: () => json(409, { error: refusal }) });
    renderAt('/orders/12');
    await screen.findByRole('heading', { level: 1, name: 'Order 12' });
    const box = await askToRemove(2);
    await userEvent.click(within(box).getByRole('button', { name: 'Yes, remove garment' }));
    expect(await within(box).findByRole('alert')).toHaveTextContent(refusal);
    expect(within(box).getByRole('button', { name: 'Yes, remove garment' })).toBeEnabled();
    expect(screen.getByRole('heading', { name: 'Garments (3)' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(deletes).toEqual([42]);
  });

  it('a delivered or cancelled order has no Remove', async () => {
    for (const status of ['delivered', 'cancelled']) {
      const reason = `Order 12 is ${status}, so its garments can no longer be removed.`;
      fakeApi({
        ...OPEN,
        status,
        garments: [garment(1, { remove: locked(reason) }), garment(2, { remove: locked(reason) })],
        actions: { ...OPEN.actions, remove_garments: locked(reason) },
      });
      const { unmount } = renderAt('/orders/12');
      await screen.findByRole('heading', { level: 1, name: 'Order 12' });
      expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
      unmount();
    }
  });

  it('while removing, both buttons are disabled, so a second click sends nothing', async () => {
    let answer;
    const { deletes } = fakeApi(OPEN, { onDelete: () => new Promise((resolve) => (answer = resolve)) });
    renderAt('/orders/12');
    await screen.findByRole('heading', { level: 1, name: 'Order 12' });
    const box = await askToRemove(2);
    fireEvent.click(within(box).getByRole('button', { name: 'Yes, remove garment' }));
    fireEvent.click(within(box).getByRole('button', { name: 'Removing…' }));
    expect(deletes).toEqual([42]);
    expect(within(box).getByRole('button', { name: 'Removing…' })).toBeDisabled();
    expect(within(box).getByRole('button', { name: 'Keep garment' })).toBeDisabled();
    answer(json(200, { garment_id: 42, order_id: 12, order_status: 'booked', number_of_garments: 2, fabric_removed: false }));
    expect(await screen.findByRole('status')).toHaveTextContent('Garment 2 (Kurta) removed. Order 12 now has 2 garments.');
  });
});
