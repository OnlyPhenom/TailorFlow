// US-7.1: give a garment to a worker on the order page. The API is
// replaced with fake replies.

import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const allowed = { allowed: true };
const locked = (reason) => ({ allowed: false, reason });

const WORKERS = [
  { worker_id: 7, name: 'Imran', phone: '03001112222', role: 'stitcher', available: true, current_garments: 2 },
  { worker_id: 8, name: 'Rashid', phone: '03003334444', role: 'cutter', available: true, current_garments: 0 },
];

const garment = (n, extra = {}) => ({
  garment_id: 40 + n,
  garment_type_id: 2,
  type_name: 'Kurta',
  fabric_id: 21,
  fabric_type: 'Lawn',
  color: 'White',
  worker_id: null,
  worker_name: null,
  worker_role: null,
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
  status: 'cutting',
  payment_status: 'advance',
  fabrics: [{ fabric_id: 21, fabric_type: 'Lawn', color: 'White' }],
  garments: [
    garment(1),
    garment(2, { worker_id: 8, worker_name: 'Rashid', worker_role: 'cutter', status: 'cutting' }),
  ],
  alterations: [],
  actions: {
    change_payment: allowed,
    edit: allowed,
    cancel: locked("Order 12 can't be cancelled because cutting has already started."),
    deliver: locked("Order 12 can't be delivered yet: 2 of 2 garments are not completed yet."),
    assign_workers: allowed,
    new_alteration: locked('Only delivered orders can be altered. Order 12 is still cutting.'),
  },
};

// A fake API: the order, the available workers, and PATCH on a garment,
// answered by `onPatch(garmentId, body)`. A successful PATCH changes what
// the next GET of the order sees. Returns the PATCHes and the URLs asked for.
function fakeApi(order, { workers = WORKERS, onPatch } = {}) {
  let current = order;
  const patches = [];
  const urls = [];
  mockFetch(async (url, options) => {
    if (url === '/api/health') return healthy();
    urls.push(url);
    if (url === '/api/workers?available=true') return json(200, workers);
    const match = url.match(/^\/api\/garments\/(\d+)$/);
    if (match && options.method === 'PATCH') {
      const garmentId = Number(match[1]);
      const body = JSON.parse(options.body);
      patches.push([garmentId, body]);
      const worker = workers.find((w) => w.worker_id === body.worker_id);
      const reply = onPatch
        ? await onPatch(garmentId, body)
        : json(200, { garment_id: garmentId, status: 'cutting', worker_id: worker.worker_id, worker_name: worker.name, worker_role: worker.role });
      if (reply.status === 200) {
        current = {
          ...current,
          garments: current.garments.map((g) =>
            g.garment_id === garmentId ? { ...g, worker_id: worker.worker_id, worker_name: worker.name, worker_role: worker.role } : g,
          ),
        };
      }
      return reply;
    }
    if (url === `/api/orders/${order.order_id}`) return json(200, current);
    return json(404, { error: 'Not found.' });
  });
  return { patches, urls };
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

// The garment's card in the Garments section.
const garmentCard = (n) => screen.getByText(new RegExp(`^Garment ${n}: `)).closest('li');
const workerLine = (n) => within(garmentCard(n)).getByText('Worker', { selector: 'dt' }).nextElementSibling;

async function openFor(n, buttonName) {
  renderAt('/orders/12');
  await screen.findByRole('heading', { level: 1, name: 'Order 12' });
  await userEvent.click(within(garmentCard(n)).getByRole('button', { name: buttonName }));
  return within(garmentCard(n)).findByRole('combobox', { name: `Worker for garment ${n}` });
}

describe('assign a worker', () => {
  it('offers only available workers with their roles, and gives the garment to the one chosen', async () => {
    const { patches, urls } = fakeApi(OPEN);
    const select = await openFor(1, 'Assign worker');
    expect(urls).toContain('/api/workers?available=true');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Choose a worker',
      'Imran (Stitcher)',
      'Rashid (Cutter)',
    ]);
    expect(select).toHaveDisplayValue('Choose a worker');
    await userEvent.selectOptions(select, 'Imran (Stitcher)');
    await userEvent.click(within(garmentCard(1)).getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Garment 1 given to Imran (Stitcher).');
    expect(patches).toEqual([[41, { worker_id: 7 }]]);
    await within(workerLine(1)).findByRole('link', { name: 'Imran' });
    expect(workerLine(1)).toHaveTextContent('Imran (Stitcher)');
    expect(within(workerLine(1)).getByRole('button', { name: 'Change worker' })).toBeInTheDocument();
    // The other garment is as it was.
    expect(workerLine(2)).toHaveTextContent('Rashid (Cutter)');
    expect(within(workerLine(2)).getByRole('button', { name: 'Change worker' })).toBeInTheDocument();
  });

  it('reassigning starts at the current worker and replaces them', async () => {
    const { patches } = fakeApi(OPEN);
    const select = await openFor(2, 'Change worker');
    expect(select).toHaveDisplayValue('Rashid (Cutter)');
    await userEvent.selectOptions(select, 'Imran (Stitcher)');
    await userEvent.click(within(garmentCard(2)).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Garment 2 given to Imran (Stitcher).');
    expect(patches).toEqual([[42, { worker_id: 7 }]]);
    await within(workerLine(2)).findByRole('link', { name: 'Imran' });
    expect(within(workerLine(2)).queryByText(/Rashid/)).not.toBeInTheDocument();
  });

  it('a worker must be chosen; the same worker, or Cancel, sends nothing', async () => {
    const { patches } = fakeApi(OPEN);
    await openFor(1, 'Assign worker');
    await userEvent.click(within(garmentCard(1)).getByRole('button', { name: 'Save' }));
    const select = within(garmentCard(1)).getByRole('combobox', { name: 'Worker for garment 1' });
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select).toHaveAccessibleDescription('Choose a worker.');
    await userEvent.click(within(garmentCard(1)).getByRole('button', { name: 'Cancel' }));
    expect(within(garmentCard(1)).queryByRole('combobox')).not.toBeInTheDocument();

    await userEvent.click(within(garmentCard(2)).getByRole('button', { name: 'Change worker' }));
    await within(garmentCard(2)).findByRole('combobox', { name: 'Worker for garment 2' });
    await userEvent.click(within(garmentCard(2)).getByRole('button', { name: 'Save' }));
    expect(within(garmentCard(2)).queryByRole('combobox')).not.toBeInTheDocument();
    expect(patches).toEqual([]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it("a current worker who is now unavailable isn't offered", async () => {
    const away = { ...OPEN, garments: [garment(1, { worker_id: 9, worker_name: 'Sajid', worker_role: 'finisher' })] };
    fakeApi(away);
    const select = await openFor(1, 'Change worker');
    expect(within(select).queryByRole('option', { name: /Sajid/ })).not.toBeInTheDocument();
    expect(select).toHaveDisplayValue('Choose a worker');
    // Save asks for a choice rather than keeping the unavailable worker.
    await userEvent.click(within(garmentCard(1)).getByRole('button', { name: 'Save' }));
    expect(select).toHaveAccessibleDescription('Choose a worker.');
  });

  it('with nobody available, it says so and links to Workers', async () => {
    fakeApi(OPEN, { workers: [] });
    renderAt('/orders/12');
    await screen.findByRole('heading', { level: 1, name: 'Order 12' });
    await userEvent.click(within(garmentCard(1)).getByRole('button', { name: 'Assign worker' }));
    expect(await within(garmentCard(1)).findByText(/No workers are available right now/)).toBeInTheDocument();
    expect(within(garmentCard(1)).getByRole('link', { name: 'Workers' })).toHaveAttribute('href', '/workers');
    await userEvent.click(within(garmentCard(1)).getByRole('button', { name: 'Close' }));
    expect(within(garmentCard(1)).getByRole('button', { name: 'Assign worker' })).toBeInTheDocument();
  });

  it("the API's refusal is shown in its words, and the choice stays open", async () => {
    const refusal = "This worker is marked as unavailable and can't be given new work.";
    const { patches } = fakeApi(OPEN, { onPatch: () => json(409, { error: refusal }) });
    const select = await openFor(1, 'Assign worker');
    await userEvent.selectOptions(select, 'Rashid (Cutter)');
    await userEvent.click(within(garmentCard(1)).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(refusal);
    expect(select).toHaveDisplayValue('Rashid (Cutter)');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(patches).toHaveLength(1);
  });

  it('a delivered or cancelled order has no Assign or Change worker', async () => {
    for (const status of ['delivered', 'cancelled']) {
      fakeApi({
        ...OPEN,
        status,
        actions: { ...OPEN.actions, assign_workers: locked(`Order 12 is ${status}, so its garments can no longer be changed.`) },
      });
      const { unmount } = renderAt('/orders/12');
      await screen.findByRole('heading', { level: 1, name: 'Order 12' });
      expect(screen.queryByRole('button', { name: /Assign worker|Change worker/ })).not.toBeInTheDocument();
      unmount();
    }
  });

  it('while saving, Save and Cancel are disabled, and Enter pressed twice sends one request', async () => {
    let answer;
    const { patches } = fakeApi(OPEN, { onPatch: () => new Promise((resolve) => (answer = resolve)) });
    const select = await openFor(1, 'Assign worker');
    await userEvent.selectOptions(select, 'Imran (Stitcher)');
    fireEvent.submit(select.closest('form'));
    fireEvent.submit(select.closest('form'));
    expect(patches).toHaveLength(1);
    expect(within(garmentCard(1)).getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(within(garmentCard(1)).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    answer(json(200, { garment_id: 41, status: 'not_started', worker_id: 7, worker_name: 'Imran', worker_role: 'stitcher' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Garment 1 given to Imran (Stitcher).');
  });
});
