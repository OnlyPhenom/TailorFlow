// US-4.2: update a customer's measurements (the record form, filled in with
// the latest values) and the history of one measurement. The API is
// replaced with fake replies.

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const KURTA_LATEST = {
  garment_type_id: 2,
  type_name: 'Kurta',
  date_recorded: '2026-11-20',
  values: [
    { garment_measurement_id: 11, measurement_name: 'Length', value: 107, unit: 'cm', date_recorded: '2026-11-01' },
    { garment_measurement_id: 12, measurement_name: 'Chest', value: 40.5, unit: 'in', date_recorded: '2026-11-20' },
  ],
};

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
  measurements: [KURTA_LATEST],
};

const TYPES = [{ garment_type_id: 2, type_name: 'Kurta', measurement_count: 3, option_count: 0 }];
const KURTA_FIELDS = [
  { garment_measurement_id: 11, measurement_name: 'Length', uses: 1 },
  { garment_measurement_id: 12, measurement_name: 'Chest', uses: 2 },
  { garment_measurement_id: 13, measurement_name: 'Sleeve', uses: 0 },
];

const HISTORY = {
  12: [
    { measurement_id: 31, value: 104, unit: 'cm', date_recorded: '2026-12-05' },
    { measurement_id: 30, value: 41, unit: 'in', date_recorded: '2026-12-05' },
    { measurement_id: 7, value: 40.5, unit: 'in', date_recorded: '2026-11-20' },
  ],
  13: [],
};
const NAMES = { 11: 'Length', 12: 'Chest', 13: 'Sleeve' };

// A fake API. Returns the POST bodies sent.
function fakeApi({ onPost = () => json(201, { saved: 1 }) } = {}) {
  const posts = [];
  mockFetch(async (url, options) => {
    if (url === '/api/health') return healthy();
    if (url === '/api/customers/4' && options.method === 'GET') return json(200, BILAL);
    if (url === '/api/customers/4/measurements' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      posts.push(body);
      return onPost(body);
    }
    const history = url.match(/^\/api\/customers\/4\/measurements\/(\d+)$/);
    if (history) {
      const values = HISTORY[history[1]];
      if (!values) return json(404, { error: 'Measurement not found.' });
      return json(200, {
        customer_id: 4,
        customer_name: 'Bilal Ahmed',
        garment_measurement_id: Number(history[1]),
        measurement_name: NAMES[history[1]],
        garment_type_id: 2,
        type_name: 'Kurta',
        values,
      });
    }
    if (url === '/api/garment-types') return json(200, TYPES);
    if (url === '/api/garment-types/2') return json(200, { ...TYPES[0], measurements: KURTA_FIELDS, categories: [] });
    if (url.startsWith('/api/customers/')) return json(404, { error: 'Customer not found.' });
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

const input = (name) => screen.getByLabelText(name, { selector: 'input' });
const unit = (name) => screen.getByRole('combobox', { name: `${name} unit` });
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }));
const openForm = async () => {
  renderAt('/customers/4/measurements/new?type=2');
  await screen.findByRole('group', { name: 'Update Kurta measurements' });
};

describe('update measurements', () => {
  it("Update on the profile opens the form filled with the latest values, their units and dates", async () => {
    fakeApi();
    renderAt('/customers/4');
    await userEvent.click(await screen.findByRole('link', { name: 'Update Kurta measurements' }));
    expect(await screen.findByRole('group', { name: 'Update Kurta measurements' })).toBeInTheDocument();
    expect(screen.getByLabelText('Garment type')).toHaveValue('2');

    expect(input('Length')).toHaveValue('107');
    expect(unit('Length')).toHaveValue('cm');
    expect(input('Length')).toHaveAccessibleDescription('107 cm on 1 Nov 2026 · History');
    expect(unit('Chest')).toHaveValue('in');
    expect(input('Chest')).toHaveValue('40.5');
    expect(input('Chest')).toHaveAccessibleDescription('40.5 in on 20 Nov 2026 · History');
    // Never measured: empty, inches, no date.
    expect(input('Sleeve')).toHaveValue('');
    expect(unit('Sleeve')).toHaveValue('in');
    expect(input('Sleeve')).not.toHaveAttribute('aria-describedby');
  });

  it('sends only the values that changed (a new value, a new unit, or one not taken before)', async () => {
    const { posts } = fakeApi();
    await openForm();
    await userEvent.selectOptions(unit('Length'), 'in'); // the unit changed
    await userEvent.clear(input('Chest'));
    await userEvent.type(input('Chest'), '41'); // the value changed
    await userEvent.type(input('Sleeve'), '24'); // new
    await save();

    expect(await screen.findByText('Kurta measurements saved.')).toBeInTheDocument();
    expect(posts).toEqual([
      {
        garment_type_id: 2,
        values: [
          { garment_measurement_id: 11, value: 107, unit: 'in' },
          { garment_measurement_id: 12, value: 41, unit: 'in' },
          { garment_measurement_id: 13, value: 24, unit: 'in' },
        ],
      },
    ]);
  });

  it('the same value typed differently is not a change; with nothing changed, nothing is sent', async () => {
    const { posts } = fakeApi();
    await openForm();
    await userEvent.clear(input('Chest'));
    await userEvent.type(input('Chest'), '40.50');
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent('Nothing has changed. Change a value before saving.');
    expect(posts).toEqual([]);

    // Changing it back and forth counts as unchanged too.
    await userEvent.selectOptions(unit('Length'), 'in');
    await userEvent.selectOptions(unit('Length'), 'cm');
    await save();
    expect(posts).toEqual([]);
  });

  it("a recorded value can't be emptied, since the old values are kept", async () => {
    const { posts } = fakeApi();
    await openForm();
    await userEvent.clear(input('Chest'));
    await userEvent.type(input('Sleeve'), '24');
    await save();
    const message = "Chest can't be left empty: it is 40.5 in. Type the new value, or put it back.";
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(input('Chest')).toHaveAttribute('aria-invalid', 'true');
    expect(input('Chest')).toHaveAccessibleDescription(`40.5 in on 20 Nov 2026 · History ${message}`);
    expect(posts).toEqual([]);
  });

  it('a new value is still checked: greater than 0, a number', async () => {
    const { posts } = fakeApi();
    await openForm();
    await userEvent.clear(input('Length'));
    await userEvent.type(input('Length'), '0');
    await save();
    expect(screen.getByText('Length must be greater than 0.')).toBeInTheDocument();
    expect(posts).toEqual([]);
  });

  it("each row's History link opens that measurement's history", async () => {
    fakeApi();
    await openForm();
    const row = input('Chest').closest('.measure-row');
    await userEvent.click(within(row).getByRole('link', { name: 'History' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Kurta chest history' })).toBeInTheDocument();
  });
});

describe('the history of one measurement', () => {
  it('opens from the profile and lists every value, newest first, the first marked latest', async () => {
    fakeApi();
    renderAt('/customers/4');
    await userEvent.click(await screen.findByRole('link', { name: 'Chest history' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Kurta chest history' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bilal Ahmed' })).toHaveAttribute('href', '/customers/4');

    const list = screen.getByRole('list', { name: 'Recorded values, newest first' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '104 cmLatestRecorded 5 Dec 2026',
      '41 inRecorded 5 Dec 2026',
      '40.5 inRecorded 20 Nov 2026',
    ]);
    expect(screen.getByRole('link', { name: 'Update Kurta measurements' })).toHaveAttribute(
      'href',
      '/customers/4/measurements/new?type=2',
    );
  });

  it('says so when the measurement was never taken', async () => {
    fakeApi();
    renderAt('/customers/4/measurements/13');
    expect(await screen.findByText('No sleeve recorded yet')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Recorded values, newest first' })).not.toBeInTheDocument();
  });

  it('an unknown measurement or customer shows "not found"', async () => {
    fakeApi();
    const { unmount } = renderAt('/customers/4/measurements/99');
    expect(await screen.findByRole('heading', { level: 1, name: 'Measurement not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the customer' })).toHaveAttribute('href', '/customers/4');
    unmount();

    renderAt('/customers/77/measurements/12');
    expect(await screen.findByRole('heading', { level: 1, name: 'Customer not found' })).toBeInTheDocument();
  });
});
