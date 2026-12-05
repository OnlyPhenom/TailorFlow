// US-4.1: record a customer's measurements for one garment type. The API
// is replaced with fake replies.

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

const TYPES = [
  { garment_type_id: 2, type_name: 'Kurta', measurement_count: 3, option_count: 0 },
  { garment_type_id: 4, type_name: 'Trouser', measurement_count: 2, option_count: 0 },
  { garment_type_id: 9, type_name: 'Cap', measurement_count: 0, option_count: 0 },
];
const FIELDS = {
  2: [
    { garment_measurement_id: 11, measurement_name: 'Length', uses: 0 },
    { garment_measurement_id: 12, measurement_name: 'Chest', uses: 0 },
    { garment_measurement_id: 13, measurement_name: 'Sleeve', uses: 0 },
  ],
  4: [
    { garment_measurement_id: 20, measurement_name: 'Length', uses: 0 },
    { garment_measurement_id: 21, measurement_name: 'Waist', uses: 0 },
  ],
  9: [],
};

// A fake API. POST /customers/4/measurements is answered by `onPost(body)`;
// after a 201 the profile shows `afterSave` as its measurements. Returns
// the POST bodies sent.
function fakeApi({ types = TYPES, onPost = () => json(201, { saved: 1 }), afterSave = [] } = {}) {
  const posts = [];
  let measurements = [];
  mockFetch(async (url, options) => {
    if (url === '/api/health') return healthy();
    if (url === '/api/customers/4' && options.method === 'GET') return json(200, { ...BILAL, measurements });
    if (url === '/api/customers/4/measurements' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      posts.push(body);
      const reply = await onPost(body);
      if (reply.status === 201) measurements = afterSave;
      return reply;
    }
    if (url === '/api/garment-types') return json(200, types);
    const type = url.match(/^\/api\/garment-types\/(\d+)$/);
    if (type && FIELDS[type[1]]) {
      const found = types.find((t) => t.garment_type_id === Number(type[1]));
      return json(200, { ...found, measurements: FIELDS[type[1]], categories: [] });
    }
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

const chooseType = async (name) => userEvent.selectOptions(await screen.findByLabelText('Garment type'), name);
const type = (label, text) => userEvent.type(screen.getByLabelText(label, { selector: 'input' }), text);
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }));

describe('record measurements', () => {
  it('opens from the profile for that customer; only the chosen type\'s fields are shown, on one form', async () => {
    fakeApi();
    renderAt('/customers/4');
    await userEvent.click(await screen.findByRole('link', { name: 'Record measurements' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Record measurements' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bilal Ahmed' })).toHaveAttribute('href', '/customers/4');

    // Nothing to fill in until a type is chosen.
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();

    await chooseType('Kurta');
    const form = await screen.findByRole('group', { name: 'Kurta measurements' });
    expect(within(form).getAllByRole('textbox').map((input) => input.labels[0].textContent)).toEqual([
      'Length',
      'Chest',
      'Sleeve',
    ]);
    expect(screen.queryByLabelText('Waist', { selector: 'input' })).not.toBeInTheDocument();

    // Another type shows its own fields instead, with nothing filled in.
    await type('Chest', '40');
    await chooseType('Trouser');
    const trouser = await screen.findByRole('group', { name: 'Trouser measurements' });
    expect(within(trouser).getAllByRole('textbox').map((input) => input.labels[0].textContent)).toEqual([
      'Length',
      'Waist',
    ]);
    expect(screen.getByLabelText('Length', { selector: 'input' })).toHaveValue('');
  });

  it('each value has its own unit, inches unless changed', async () => {
    fakeApi();
    renderAt('/customers/4/measurements/new?type=2');
    await screen.findByRole('group', { name: 'Kurta measurements' });
    for (const name of ['Length', 'Chest', 'Sleeve']) {
      const unit = screen.getByRole('combobox', { name: `${name} unit` });
      expect(unit).toHaveValue('in');
      expect(within(unit).getAllByRole('option').map((o) => o.textContent)).toEqual(['inches', 'cm']);
    }
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Chest unit' }), 'cm');
    expect(screen.getByRole('combobox', { name: 'Chest unit' })).toHaveValue('cm');
    expect(screen.getByRole('combobox', { name: 'Length unit' })).toHaveValue('in');
  });

  it('saves the filled-in values in one request, skipping empty ones, then the profile shows them', async () => {
    const { posts } = fakeApi({
      afterSave: [
        {
          garment_type_id: 2,
          type_name: 'Kurta',
          date_recorded: '2026-12-05',
          values: [
            { garment_measurement_id: 12, measurement_name: 'Chest', value: 104, unit: 'cm', date_recorded: '2026-12-05' },
            { garment_measurement_id: 13, measurement_name: 'Sleeve', value: 24.5, unit: 'in', date_recorded: '2026-12-05' },
          ],
        },
      ],
    });
    renderAt('/customers/4/measurements/new?type=2');
    await screen.findByRole('group', { name: 'Kurta measurements' });
    // In any order; Length is left empty.
    await type('Sleeve', ' 24.5 ');
    await type('Chest', '104');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Chest unit' }), 'cm');
    await save();

    expect(await screen.findByText('Kurta measurements saved.')).toHaveAttribute('role', 'status');
    expect(screen.getByRole('heading', { level: 1, name: 'Bilal Ahmed' })).toBeInTheDocument();
    expect(posts).toEqual([
      {
        garment_type_id: 2,
        values: [
          { garment_measurement_id: 12, value: 104, unit: 'cm' },
          { garment_measurement_id: 13, value: 24.5, unit: 'in' },
        ],
      },
    ]);
    const shown = screen.getByLabelText('Kurta measurements');
    const valueOf = (name) => within(shown).getByText(name).closest('div').querySelector('dd');
    expect(valueOf('Chest')).toHaveTextContent('104 cm');
    expect(valueOf('Sleeve')).toHaveTextContent('24.5 in');
  });

  it('values must be numbers greater than 0: each wrong one is marked and nothing is sent', async () => {
    const { posts } = fakeApi();
    renderAt('/customers/4/measurements/new?type=2');
    await screen.findByRole('group', { name: 'Kurta measurements' });
    await type('Length', '0');
    await type('Chest', '-3');
    await type('Sleeve', '24in');
    await save();
    expect(screen.getByText('Length must be greater than 0.')).toBeInTheDocument();
    expect(screen.getByText('Chest must be greater than 0.')).toBeInTheDocument();
    expect(screen.getByText('Sleeve must be a number, like 38.5.')).toBeInTheDocument();
    expect(screen.getByLabelText('Sleeve', { selector: 'input' })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Sleeve', { selector: 'input' })).toHaveAccessibleDescription(
      'Sleeve must be a number, like 38.5.',
    );

    await userEvent.clear(screen.getByLabelText('Length', { selector: 'input' }));
    await type('Length', '1000');
    await userEvent.clear(screen.getByLabelText('Chest', { selector: 'input' }));
    await type('Chest', '41.256');
    await userEvent.clear(screen.getByLabelText('Sleeve', { selector: 'input' }));
    await save();
    expect(screen.getByText('Length must be less than 1000.')).toBeInTheDocument();
    expect(screen.getByText('Chest can have at most 2 decimal places.')).toBeInTheDocument();
    expect(screen.getByLabelText('Sleeve', { selector: 'input' })).not.toHaveAttribute('aria-invalid');
    expect(posts).toEqual([]);
  });

  it('with every field empty, it asks for at least one and sends nothing', async () => {
    const { posts } = fakeApi();
    renderAt('/customers/4/measurements/new?type=2');
    await screen.findByRole('group', { name: 'Kurta measurements' });
    await type('Chest', '   ');
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter at least one measurement before saving.');
    expect(posts).toEqual([]);
  });

  it("the API's refusal is shown in its words, and the values stay", async () => {
    fakeApi({ onPost: () => json(400, { error: 'Chest must be less than 1000.' }) });
    renderAt('/customers/4/measurements/new?type=2');
    await screen.findByRole('group', { name: 'Kurta measurements' });
    await type('Chest', '40');
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Chest must be less than 1000.');
    expect(screen.getByLabelText('Chest', { selector: 'input' })).toHaveValue('40');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('clicking Save twice sends only one request', async () => {
    let answer;
    const { posts } = fakeApi({ onPost: () => new Promise((resolve) => (answer = resolve)) });
    renderAt('/customers/4/measurements/new?type=2');
    await screen.findByRole('group', { name: 'Kurta measurements' });
    await type('Chest', '40');
    const button = screen.getByRole('button', { name: 'Save' });
    await userEvent.click(button);
    await userEvent.click(button);
    expect(posts).toHaveLength(1);
    answer(json(201, { saved: 1 }));
    expect(await screen.findByText('Kurta measurements saved.')).toBeInTheDocument();
  });

  it('two submits in the same moment (Enter pressed twice) send only one request', async () => {
    let answer;
    const { posts } = fakeApi({ onPost: () => new Promise((resolve) => (answer = resolve)) });
    renderAt('/customers/4/measurements/new?type=2');
    await screen.findByRole('group', { name: 'Kurta measurements' });
    await type('Chest', '40');
    const form = screen.getByLabelText('Chest', { selector: 'input' }).closest('form');
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(posts).toHaveLength(1);
    answer(json(201, { saved: 1 }));
    expect(await screen.findByText('Kurta measurements saved.')).toBeInTheDocument();
  });

  it('Cancel goes back to the customer and sends nothing', async () => {
    const { posts } = fakeApi();
    renderAt('/customers/4/measurements/new?type=2');
    await screen.findByRole('group', { name: 'Kurta measurements' });
    await type('Chest', '40');
    await userEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Bilal Ahmed' })).toBeInTheDocument();
    expect(screen.queryByText(/measurements saved/)).not.toBeInTheDocument();
    expect(posts).toEqual([]);
  });

  it('a type with no measurements says so and has nothing to save', async () => {
    fakeApi();
    renderAt('/customers/4/measurements/new?type=9');
    expect(await screen.findByText('This garment type has no measurements yet.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('with no garment types yet, it links to adding one', async () => {
    fakeApi({ types: [] });
    renderAt('/customers/4/measurements/new');
    expect(await screen.findByText('No garment types yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+ Add garment type' })).toHaveAttribute('href', '/garment-types/new');
  });

  it('an unknown customer shows "Customer not found"', async () => {
    fakeApi();
    renderAt('/customers/99/measurements/new');
    expect(await screen.findByRole('heading', { level: 1, name: 'Customer not found' })).toBeInTheDocument();
  });

  it('an unknown type in the address is treated as none chosen', async () => {
    fakeApi();
    renderAt('/customers/4/measurements/new?type=77');
    expect(await screen.findByLabelText('Garment type')).toHaveValue('');
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });
});
