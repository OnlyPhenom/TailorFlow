// US-5.3: a worker's page with their current garments, and editing a
// worker. The API is replaced with fake replies.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const ZUBAIR = {
  worker_id: 4,
  name: 'Zubair',
  phone: '03000000204',
  role: 'stitcher',
  available: true,
  garments: [
    {
      garment_id: 21,
      order_id: 7,
      type_name: 'Kurta',
      fabric_type: 'Lawn',
      color: 'White',
      options: 'Collar: Band',
      status: 'stitching',
      delivery_date: '2026-12-08',
      customer_name: 'Adeel Khan',
    },
    {
      garment_id: 30,
      order_id: 9,
      type_name: 'Shalwar Kameez',
      fabric_type: 'Cotton',
      color: 'Grey',
      options: '',
      status: 'not_started',
      delivery_date: '2026-12-12',
      customer_name: 'Kamran Ali',
    },
  ],
};
const AKRAM = { worker_id: 5, name: 'Akram', phone: '03000000205', role: 'finisher', available: true, garments: [] };

// A fake API. GET /workers/:id answers from `workers` (a function, so a
// test can change what the next load sees), PUT /workers/:id is answered
// by `onPut(body)`. Returns the PUT bodies sent and how many loads there were.
function fakeApi({ workers = () => [ZUBAIR, AKRAM], onPut = (body, id) => json(200, { worker_id: id }) } = {}) {
  const puts = [];
  const loads = [];
  mockFetch((url, options) => {
    if (url === '/api/health') return healthy();
    if (url === '/api/workers') return json(200, workers().map((w) => ({ ...w, current_garments: w.garments.length })));
    const match = url.match(/^\/api\/workers\/(\d+)$/);
    if (match) {
      const id = Number(match[1]);
      if (options.method === 'PUT') {
        const body = JSON.parse(options.body);
        puts.push(body);
        return onPut(body, id);
      }
      loads.push(id);
      const worker = workers().find((w) => w.worker_id === id);
      return worker ? json(200, worker) : json(404, { error: 'Worker not found.' });
    }
    // The order page a garment links to (US-6.4).
    const order = url.match(/^\/api\/orders\/(\d+)$/);
    if (order) {
      return json(200, {
        order_id: Number(order[1]),
        order_type: 'new',
        customer_id: 9,
        customer_name: 'Kamran Ali',
        phone: '03000000109',
        order_date: '2026-12-01',
        delivery_date: '2026-12-12',
        days_left: 5,
        overdue: false,
        total_price: 3000,
        status: 'booked',
        payment_status: 'unpaid',
        fabrics: [],
        garments: [],
        alterations: [],
      });
    }
    return json(404, { error: 'Not found.' });
  });
  return { puts, loads };
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }));

describe("a worker's page", () => {
  it('the workers list links each name to their page', async () => {
    fakeApi();
    renderAt('/workers');
    await userEvent.click(await screen.findByRole('link', { name: 'Zubair' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Zubair' })).toBeInTheDocument();
  });

  it('shows the details and the current garments, each linking to its order', async () => {
    fakeApi();
    renderAt('/workers/4');
    expect(await screen.findByRole('heading', { level: 1, name: 'Zubair' })).toBeInTheDocument();
    expect(screen.getByText('0300-0000204')).toBeInTheDocument();
    expect(screen.getByText('Stitcher')).toBeInTheDocument();
    expect(screen.getByText('Available for new work')).toBeInTheDocument();

    const list = screen.getByRole('list', { name: 'Current garments' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      'KurtaStitchingLawn, White · Collar: BandOrder 7 for Adeel Khan · Delivery 8 Dec 2026',
      'Shalwar KameezNot startedCotton, GreyOrder 9 for Kamran Ali · Delivery 12 Dec 2026',
    ]);
    expect(within(items[0]).getByRole('link', { name: 'Order 7' })).toHaveAttribute('href', '/orders/7');

    await userEvent.click(within(items[1]).getByRole('link', { name: 'Order 9' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Order 9' })).toBeInTheDocument();
  });

  it('a worker with no current garments says so, and an unavailable one says they get no new work', async () => {
    fakeApi({ workers: () => [{ ...AKRAM, available: false }] });
    renderAt('/workers/5');
    expect(await screen.findByText('No current garments.')).toBeInTheDocument();
    expect(screen.getByText('Unavailable: not given new work')).toBeInTheDocument();
  });

  it('an unknown worker shows "Worker not found", on the page and the edit form', async () => {
    fakeApi();
    renderAt('/workers/99');
    expect(await screen.findByRole('heading', { level: 1, name: 'Worker not found' })).toBeInTheDocument();
    expect(screen.getByText('There is no worker 99.')).toBeInTheDocument();
  });

  it('the edit form for an unknown worker shows "Worker not found" too', async () => {
    fakeApi();
    renderAt('/workers/99/edit');
    expect(await screen.findByRole('heading', { level: 1, name: 'Worker not found' })).toBeInTheDocument();
  });
});

describe('edit a worker', () => {
  it('Edit opens the form filled in with their details', async () => {
    fakeApi();
    renderAt('/workers/4');
    await userEvent.click(await screen.findByRole('link', { name: 'Edit' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Edit Zubair' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Zubair');
    expect(screen.getByLabelText('Phone')).toHaveValue('0300-0000204');
    expect(screen.getByLabelText('Role')).toHaveValue('stitcher');
    expect(screen.getByLabelText('Available for new work')).toBeChecked();
  });

  it('saves name, phone, role and availability with the details as they were, then shows the page', async () => {
    const { puts } = fakeApi();
    renderAt('/workers/4/edit');
    const name = await screen.findByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Zubair Ahmed');
    await userEvent.clear(screen.getByLabelText('Phone'));
    await userEvent.type(screen.getByLabelText('Phone'), '03007770044');
    await userEvent.selectOptions(screen.getByLabelText('Role'), 'Cutter');
    await userEvent.click(screen.getByLabelText('Available for new work'));
    await save();

    expect(await screen.findByText('Changes saved.')).toHaveAttribute('role', 'status');
    expect(puts).toEqual([
      {
        name: 'Zubair Ahmed',
        phone: '03007770044',
        role: 'cutter',
        available: false,
        original: { name: 'Zubair', phone: '03000000204', role: 'stitcher', available: true },
      },
    ]);
  });

  it('the same checks as adding: every missing or wrong detail is marked and nothing is sent', async () => {
    const { puts } = fakeApi();
    renderAt('/workers/4/edit');
    await userEvent.clear(await screen.findByLabelText('Name'));
    await userEvent.clear(screen.getByLabelText('Phone'));
    await userEvent.type(screen.getByLabelText('Phone'), '0300-12');
    await save();
    expect(screen.getByText('Name is required.')).toBeInTheDocument();
    expect(screen.getByText('Phone must be 11 digits starting with 03, like 0321-4567890.')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(puts).toEqual([]);
  });

  it('unticking availability says their current garments stay with them', async () => {
    fakeApi();
    renderAt('/workers/4/edit');
    const box = await screen.findByLabelText('Available for new work');
    expect(screen.queryByText(/They keep/)).not.toBeInTheDocument();
    await userEvent.click(box);
    expect(box).toHaveAccessibleDescription("They keep the 2 garments they have now, but won't be offered new ones.");
  });

  it('a worker with no current garments gets no such note', async () => {
    fakeApi();
    renderAt('/workers/5/edit');
    await userEvent.click(await screen.findByLabelText('Available for new work'));
    expect(screen.queryByText(/They keep/)).not.toBeInTheDocument();
  });

  it('a phone another worker has shows the message with a link to that worker', async () => {
    fakeApi({
      onPut: () => json(409, { error: 'A worker with this phone number already exists.', worker_id: 5, worker_name: 'Akram' }),
    });
    renderAt('/workers/4/edit');
    await screen.findByLabelText('Name');
    await save();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('A worker with this phone number already exists. It belongs to Akram.');
    expect(within(alert).getByRole('link', { name: 'Akram' })).toHaveAttribute('href', '/workers/5');
  });

  it('when someone else changed the worker meanwhile, it says so and can load the latest details', async () => {
    let current = ZUBAIR;
    const { loads } = fakeApi({
      workers: () => [current, AKRAM],
      onPut: () =>
        json(409, {
          error: 'Someone else changed this worker while you were editing. Load the latest details and make your change again.',
          changed: true,
        }),
    });
    renderAt('/workers/4/edit');
    await screen.findByLabelText('Name');
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed this worker while you were editing.');

    current = { ...ZUBAIR, name: 'Zubair Khan', role: 'cutter' };
    await userEvent.click(screen.getByRole('button', { name: 'Load the latest details' }));
    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveValue('Zubair Khan'));
    expect(screen.getByLabelText('Role')).toHaveValue('cutter');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(loads).toEqual([4, 4]);
  });

  it('clicking Save twice sends only one request', async () => {
    let answer;
    const { puts } = fakeApi({ onPut: () => new Promise((resolve) => (answer = resolve)) });
    renderAt('/workers/4/edit');
    const button = await screen.findByRole('button', { name: 'Save' });
    await userEvent.click(button);
    await userEvent.click(button);
    expect(puts).toHaveLength(1);
    answer(json(200, { worker_id: 4 }));
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
  });

  it('Cancel goes back to the worker and sends nothing', async () => {
    const { puts } = fakeApi();
    renderAt('/workers/4/edit');
    await userEvent.type(await screen.findByLabelText('Name'), ' changed');
    await userEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Zubair' })).toBeInTheDocument();
    expect(screen.queryByText('Changes saved.')).not.toBeInTheDocument();
    expect(puts).toEqual([]);
  });
});
