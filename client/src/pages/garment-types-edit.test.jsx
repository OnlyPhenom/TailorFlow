// US-3.2: editing a garment type. The API is replaced with fake replies.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

// Chest has recorded measurements and Band is chosen on garments, so
// neither can be removed.
const KURTA = {
  garment_type_id: 3,
  type_name: 'Kurta',
  measurements: [
    { garment_measurement_id: 11, measurement_name: 'Length', uses: 0 },
    { garment_measurement_id: 12, measurement_name: 'Chest', uses: 3 },
  ],
  categories: [
    {
      category: 'Collar',
      options: [
        { option_id: 1, option_name: 'Band', uses: 2 },
        { option_id: 2, option_name: 'Shirt', uses: 0 },
      ],
    },
    { category: 'Cuff', options: [{ option_id: 3, option_name: 'Plain', uses: 0 }] },
  ],
};

// A fake API: GET /garment-types/3 answers `current()`, PUT is answered by
// `onPut(body)`. Returns the PUT bodies sent.
function fakeApi({ current = () => KURTA, onPut = () => json(200, { garment_type_id: 3 }) } = {}) {
  const puts = [];
  mockFetch((url, options) => {
    if (url === '/api/health') return healthy();
    if (url === '/api/garment-types/3' && options.method === 'PUT') {
      const body = JSON.parse(options.body);
      puts.push(body);
      return onPut(body);
    }
    if (url === '/api/garment-types/3') return json(200, current());
    return json(404, { error: 'Garment type not found.' });
  });
  return { puts };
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
const removeButton = (label) => screen.queryByRole('button', { name: label });

async function openEdit() {
  renderAt('/garment-types/3/edit');
  await screen.findByRole('heading', { level: 1, name: 'Edit Kurta' });
}

describe('edit a garment type', () => {
  it('the type page has Edit, which opens the form filled in', async () => {
    fakeApi();
    renderAt('/garment-types/3');
    await userEvent.click(await screen.findByRole('link', { name: 'Edit' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Edit Kurta' })).toBeInTheDocument();
    expect(box('Name')).toHaveValue('Kurta');
    expect(box('Measurement 1')).toHaveValue('Length');
    expect(box('Measurement 2')).toHaveValue('Chest');
    expect(box('Category 1 name')).toHaveValue('Collar');
    expect(box('Category 1 option 2')).toHaveValue('Shirt');
    expect(box('Category 2 option 1')).toHaveValue('Plain');
  });

  it('saves renames, removals and additions, keeping the ids of saved rows, then opens the type', async () => {
    const { puts } = fakeApi();
    await openEdit();
    await userEvent.clear(box('Name'));
    await userEvent.type(box('Name'), 'Long kurta');
    await userEvent.clear(box('Measurement 2'));
    await userEvent.type(box('Measurement 2'), 'Chest round');
    await click('Remove measurement 1');
    await click('+ Add measurement');
    await userEvent.type(box('Measurement 2'), 'Waist');
    await userEvent.clear(box('Category 1 name'));
    await userEvent.type(box('Category 1 name'), 'Neck');
    await click('Remove category 1 option 2');
    await click('Remove category 2');
    await click('Save');

    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toEqual({
      type_name: 'Long kurta',
      measurements: [{ garment_measurement_id: 12, measurement_name: 'Chest round' }, { measurement_name: 'Waist' }],
      categories: [{ category: 'Neck', options: [{ option_id: 1, option_name: 'Band' }] }],
      original: KURTA,
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Kurta' })).toBeInTheDocument();
  });

  it("anything in use says so and has no Remove, while everything else can be removed", async () => {
    fakeApi();
    await openEdit();
    expect(screen.getByText(/can be renamed, but not removed/)).toBeInTheDocument();

    expect(removeButton('Remove measurement 2')).toBeNull();
    expect(box('Measurement 2')).toHaveAccessibleDescription(
      "Used in 3 recorded measurements, so it can't be removed.",
    );
    expect(removeButton('Remove measurement 1')).toBeInTheDocument();

    expect(removeButton('Remove category 1 option 1')).toBeNull();
    expect(box('Category 1 option 1')).toHaveAccessibleDescription("Used by 2 garments, so it can't be removed.");
    expect(removeButton('Remove category 1')).toBeNull();
    expect(box('Category 1 name')).toHaveAccessibleDescription(
      "Some of its options are used by garments, so it can't be removed.",
    );
    expect(removeButton('Remove category 1 option 2')).toBeInTheDocument();
    expect(removeButton('Remove category 2')).toBeInTheDocument();
  });

  it('a saved row that is emptied is marked instead of being removed, and nothing is sent', async () => {
    const { puts } = fakeApi();
    await openEdit();
    await userEvent.clear(box('Measurement 1'));
    await userEvent.clear(box('Category 2 option 1'));
    await click('Save');
    expect(box('Measurement 1')).toHaveAccessibleDescription('Type a name, or remove it.');
    expect(within(screen.getByRole('group', { name: 'Category 2' })).getByText('Type a name, or remove it.')).toBeInTheDocument();
    expect(puts).toEqual([]);
  });

  it('when someone else changed the type meanwhile, it says so and can load the latest details', async () => {
    let latest = KURTA;
    fakeApi({
      current: () => latest,
      onPut: () =>
        json(409, {
          error: 'Someone else changed this garment type while you were editing. Load the latest details and make your change again.',
          changed: true,
        }),
    });
    await openEdit();
    await userEvent.type(box('Measurement 1'), ' full');
    await click('Save');
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed this garment type');

    latest = { ...KURTA, type_name: 'Kurta new', measurements: [{ ...KURTA.measurements[0], measurement_name: 'Height' }, KURTA.measurements[1]] };
    await click('Load the latest details');
    expect(await screen.findByRole('heading', { level: 1, name: 'Edit Kurta new' })).toBeInTheDocument();
    expect(box('Measurement 1')).toHaveValue('Height');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a name another type has shows the message with a link to that type', async () => {
    fakeApi({
      onPut: () =>
        json(409, { error: 'There is already a garment type called Sherwani.', garment_type_id: 5, type_name: 'Sherwani' }),
    });
    await openEdit();
    await userEvent.clear(box('Name'));
    await userEvent.type(box('Name'), 'sherwani');
    await click('Save');
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('link', { name: 'Open Sherwani' })).toHaveAttribute('href', '/garment-types/5');
  });

  it("the API's refusal to remove something just put in use is shown in its words", async () => {
    const message =
      'This can\'t be saved: the option "Shirt" (Collar) is used by 1 garment. Something in use can\'t be removed, but it can be renamed.';
    fakeApi({ onPut: () => json(409, { error: message, in_use: [] }) });
    await openEdit();
    await click('Remove category 1 option 2');
    await click('Save');
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('Cancel goes back to the type and sends nothing', async () => {
    const { puts } = fakeApi();
    await openEdit();
    await userEvent.type(box('Name'), ' changed');
    await userEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Kurta' })).toBeInTheDocument();
    expect(puts).toEqual([]);
  });

  it('an unknown type shows "Garment type not found"', async () => {
    fakeApi();
    renderAt('/garment-types/99/edit');
    expect(await screen.findByRole('heading', { level: 1, name: 'Garment type not found' })).toBeInTheDocument();
  });
});
