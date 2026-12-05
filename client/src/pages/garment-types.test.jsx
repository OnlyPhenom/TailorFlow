// US-3.1: the garment types list, adding a type with its measurements and
// design options, and one type's details. The API is replaced with fake
// replies.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const KURTA = {
  garment_type_id: 3,
  type_name: 'Kurta',
  measurements: [
    { garment_measurement_id: 11, measurement_name: 'Length' },
    { garment_measurement_id: 12, measurement_name: 'Chest' },
  ],
  categories: [
    {
      category: 'Collar',
      options: [
        { option_id: 1, option_name: 'Band' },
        { option_id: 2, option_name: 'Shirt' },
      ],
    },
    { category: 'Cuff', options: [{ option_id: 3, option_name: 'Plain' }] },
  ],
};

// A fake API: the list from `list`, GET /garment-types/:id from `types`,
// POST answered by `onPost(body)`. Returns the POST bodies sent.
function fakeApi({ list = [], types = [KURTA], onPost = () => json(201, { garment_type_id: 3 }) } = {}) {
  const posts = [];
  mockFetch((url, options) => {
    if (url === '/api/health') return healthy();
    if (url === '/api/garment-types' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      posts.push(body);
      return onPost(body);
    }
    if (url === '/api/garment-types') return json(200, list);
    const id = Number(url.match(/^\/api\/garment-types\/(\d+)$/)?.[1]);
    const type = types.find((t) => t.garment_type_id === id);
    return type ? json(200, type) : json(404, { error: 'Garment type not found.' });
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

const box = (label) => screen.getByRole('textbox', { name: label });
const click = (name) => userEvent.click(screen.getByRole('button', { name }));

describe('garment types list', () => {
  it('lists every type with its number of measurements and options, and offers to add one', async () => {
    fakeApi({
      list: [
        { garment_type_id: 3, type_name: 'Kurta', measurement_count: 5, option_count: 6 },
        { garment_type_id: 9, type_name: 'Lungi', measurement_count: 1, option_count: 0 },
      ],
    });
    renderAt('/garment-types');
    const list = await screen.findByRole('list', { name: 'All garment types' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Kurta5 measurements · 6 options',
      'Lungi1 measurement · 0 options',
    ]);
    expect(screen.getByRole('link', { name: 'Kurta' })).toHaveAttribute('href', '/garment-types/3');
    expect(screen.getByRole('link', { name: '+ Add garment type' })).toHaveAttribute('href', '/garment-types/new');
  });

  it('with no types yet, it says so', async () => {
    fakeApi();
    renderAt('/garment-types');
    expect(await screen.findByText('No garment types yet')).toBeInTheDocument();
  });
});

describe('add a garment type', () => {
  it('saves the name, measurements and options grouped by category, then opens the new type', async () => {
    const { posts } = fakeApi();
    renderAt('/garment-types/new');
    await userEvent.type(box('Name'), 'Kurta');
    await userEvent.type(box('Measurement 1'), 'Length');
    await click('+ Add measurement');
    await userEvent.type(box('Measurement 2'), 'Chest');

    await click('+ Add category');
    await userEvent.type(box('Category 1 name'), 'Collar');
    await userEvent.type(box('Category 1 option 1'), 'Band');
    await click('+ Add option');
    await userEvent.type(box('Category 1 option 2'), 'Shirt');
    await click('Save');

    expect(await screen.findByRole('heading', { level: 1, name: 'Kurta' })).toBeInTheDocument();
    expect(posts).toEqual([
      { type_name: 'Kurta', measurements: ['Length', 'Chest'], categories: [{ category: 'Collar', options: ['Band', 'Shirt'] }] },
    ]);
  });

  it('marks every problem next to its field and sends nothing', async () => {
    const { posts } = fakeApi();
    renderAt('/garment-types/new');
    await click('+ Add category');
    await userEvent.type(box('Category 1 option 1'), 'Band');
    await click('Save');

    expect(screen.getByText('Name is required.')).toBeInTheDocument();
    expect(box('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Add at least one measurement.')).toBeInTheDocument();
    expect(screen.getByText('Give this category a name.')).toBeInTheDocument();
    expect(box('Category 1 name')).toHaveAttribute('aria-invalid', 'true');
    expect(posts).toEqual([]);
  });

  it('a measurement listed twice, ignoring capitals, is marked and nothing is sent', async () => {
    const { posts } = fakeApi();
    renderAt('/garment-types/new');
    await userEvent.type(box('Name'), 'Kurta');
    await userEvent.type(box('Measurement 1'), 'Length');
    await click('+ Add measurement');
    await userEvent.type(box('Measurement 2'), ' LENGTH');
    await click('Save');

    expect(box('Measurement 1')).not.toHaveAttribute('aria-invalid');
    expect(box('Measurement 2')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('This measurement is listed twice.')).toBeInTheDocument();
    expect(posts).toEqual([]);
  });

  it('a message stays with its own row when a row above it is removed', async () => {
    fakeApi();
    renderAt('/garment-types/new');
    await userEvent.type(box('Name'), 'Kurta');
    await userEvent.type(box('Measurement 1'), 'Length');
    await click('+ Add measurement');
    await userEvent.type(box('Measurement 2'), 'length');
    await click('+ Add measurement');
    await userEvent.type(box('Measurement 3'), 'Chest');
    await click('Save');
    expect(box('Measurement 2')).toHaveAttribute('aria-invalid', 'true');

    await click('Remove measurement 1');
    expect(box('Measurement 2')).toHaveValue('Chest');
    expect(box('Measurement 2')).not.toHaveAttribute('aria-invalid');
  });

  it('options must be unique within a category, categories must be unique, and a category needs an option', async () => {
    const { posts } = fakeApi();
    renderAt('/garment-types/new');
    await userEvent.type(box('Name'), 'Kurta');
    await userEvent.type(box('Measurement 1'), 'Length');
    await click('+ Add category');
    await userEvent.type(box('Category 1 name'), 'Collar');
    await userEvent.type(box('Category 1 option 1'), 'Band');
    await click('+ Add option');
    await userEvent.type(box('Category 1 option 2'), 'band');
    await click('+ Add category');
    await userEvent.type(box('Category 2 name'), 'collar');
    await userEvent.type(box('Category 2 option 1'), 'Round');
    await click('+ Add category');
    await userEvent.type(box('Category 3 name'), 'Pocket');
    await click('Save');

    expect(box('Category 1 option 2')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('This option is listed twice.')).toBeInTheDocument();
    expect(box('Category 2 name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('This category is listed twice.')).toBeInTheDocument();
    expect(screen.getByText('Add at least one option, or remove the category.')).toBeInTheDocument();
    expect(posts).toEqual([]);
  });

  it('blank rows are left out, and Remove keeps what was typed in the other rows', async () => {
    const { posts } = fakeApi();
    renderAt('/garment-types/new');
    await userEvent.type(box('Name'), 'Lungi');
    await userEvent.type(box('Measurement 1'), 'Waist');
    await click('+ Add measurement');
    await userEvent.type(box('Measurement 2'), 'Length');
    await click('+ Add measurement'); // left blank
    await click('Remove measurement 1');
    expect(box('Measurement 1')).toHaveValue('Length');

    await click('+ Add category'); // left blank
    await click('+ Add category');
    await userEvent.type(box('Category 2 name'), 'Border');
    await userEvent.type(box('Category 2 option 1'), 'Plain');
    await click('Remove category 1');
    await click('Save');

    await waitFor(() =>
      expect(posts).toEqual([
        { type_name: 'Lungi', measurements: ['Length'], categories: [{ category: 'Border', options: ['Plain'] }] },
      ]),
    );
  });

  it('after + Add or Remove, the cursor goes to the new row or the row now in its place', async () => {
    fakeApi();
    renderAt('/garment-types/new');
    await click('+ Add measurement');
    expect(box('Measurement 2')).toHaveFocus();
    await click('+ Add measurement');
    await click('Remove measurement 2');
    expect(box('Measurement 2')).toHaveFocus(); // the row that was third
    await click('Remove measurement 2');
    expect(box('Measurement 1')).toHaveFocus(); // the last row went, so the one above

    await click('+ Add category');
    expect(box('Category 1 name')).toHaveFocus();
    await click('+ Add option');
    expect(box('Category 1 option 2')).toHaveFocus();
    await click('Remove category 1 option 2');
    expect(box('Category 1 option 1')).toHaveFocus();
    await click('Remove category 1');
    expect(screen.getByRole('button', { name: '+ Add category' })).toHaveFocus();
  });

  it('a name that is taken shows the message with a link to that type', async () => {
    fakeApi({
      onPost: () =>
        json(409, { error: 'There is already a garment type called Kurta.', garment_type_id: 3, type_name: 'Kurta' }),
    });
    renderAt('/garment-types/new');
    await userEvent.type(box('Name'), 'KURTA');
    await userEvent.type(box('Measurement 1'), 'Length');
    await click('Save');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('There is already a garment type called Kurta.');
    expect(within(alert).getByRole('link', { name: 'Open Kurta' })).toHaveAttribute('href', '/garment-types/3');
  });

  it("shows any other message from the API in the API's words", async () => {
    fakeApi({ onPost: () => json(400, { error: 'Add at least one measurement.' }) });
    renderAt('/garment-types/new');
    await userEvent.type(box('Name'), 'Kurta');
    await userEvent.type(box('Measurement 1'), 'Length');
    await click('Save');
    expect(await screen.findByRole('alert')).toHaveTextContent('Add at least one measurement.');
  });

  it('Cancel goes back to the list and sends nothing', async () => {
    const { posts } = fakeApi();
    renderAt('/garment-types/new');
    await userEvent.type(box('Name'), 'Kurta');
    await userEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Garment types' })).toBeInTheDocument();
    expect(posts).toEqual([]);
  });
});

describe('one garment type', () => {
  it('shows its measurements and its options by category', async () => {
    fakeApi();
    renderAt('/garment-types/3');
    expect(await screen.findByRole('heading', { level: 1, name: 'Kurta' })).toBeInTheDocument();
    const measurements = screen.getByRole('region', { name: 'Measurements' });
    expect(within(measurements).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Length', 'Chest']);
    const options = screen.getByRole('region', { name: 'Design options' });
    expect(within(options).getByText('Collar').nextSibling).toHaveTextContent('Band, Shirt');
    expect(within(options).getByText('Cuff').nextSibling).toHaveTextContent('Plain');
  });

  it('a type without options says so', async () => {
    fakeApi({ types: [{ ...KURTA, categories: [] }] });
    renderAt('/garment-types/3');
    expect(await screen.findByText('No design options.')).toBeInTheDocument();
  });

  it('an unknown type shows "Garment type not found"', async () => {
    fakeApi();
    renderAt('/garment-types/99');
    expect(await screen.findByRole('heading', { level: 1, name: 'Garment type not found' })).toBeInTheDocument();
  });
});
