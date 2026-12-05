// US-5.1: the workers list and adding a worker. The API is replaced with
// fake replies.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const RASHID = { worker_id: 1, name: 'Rashid', phone: '03000000201', role: 'stitcher', available: true };
const NADEEM = { worker_id: 3, name: 'Nadeem', phone: '03000000203', role: 'embroiderer', available: false };

// A fake API: GET /workers answers `list`, POST /workers is answered by
// `onPost(body)`. Returns the POST bodies sent.
function fakeApi({ list = [NADEEM, RASHID], onPost = () => json(201, { worker_id: 6 }) } = {}) {
  const posts = [];
  mockFetch((url, options) => {
    if (url === '/api/health') return healthy();
    if (url === '/api/workers' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      posts.push(body);
      return onPost(body);
    }
    if (url === '/api/workers') return json(200, list);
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

async function fillIn({ name, phone, role }) {
  if (name) await userEvent.type(screen.getByLabelText('Name'), name);
  if (phone) await userEvent.type(screen.getByLabelText('Phone'), phone);
  if (role) await userEvent.selectOptions(screen.getByLabelText('Role'), role);
}

const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }));

describe('workers list', () => {
  it('lists every worker with phone, role and whether they are unavailable', async () => {
    fakeApi();
    renderAt('/workers');
    const list = await screen.findByRole('list', { name: 'All workers' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Nadeem0300-0000203EmbroidererUnavailable',
      'Rashid0300-0000201Stitcher',
    ]);
    expect(screen.getByRole('link', { name: '+ Add worker' })).toHaveAttribute('href', '/workers/new');
  });

  it('with no workers yet, it says so', async () => {
    fakeApi({ list: [] });
    renderAt('/workers');
    expect(await screen.findByText('No workers yet')).toBeInTheDocument();
  });
});

describe('add a worker', () => {
  it('saves name, phone and role, available by default, then shows the list with a note', async () => {
    const { posts } = fakeApi();
    renderAt('/workers/new');
    expect(screen.getByLabelText('Available for new work')).toBeChecked();
    await fillIn({ name: 'Faisal Khan', phone: '0300-7770001', role: 'Cutter' });
    await save();

    expect(await screen.findByRole('heading', { level: 1, name: 'Workers' })).toBeInTheDocument();
    expect(screen.getByText('Faisal Khan was added.')).toHaveAttribute('role', 'status');
    expect(posts).toEqual([{ name: 'Faisal Khan', phone: '0300-7770001', role: 'cutter', available: true }]);
  });

  it('can be added as unavailable', async () => {
    const { posts } = fakeApi();
    renderAt('/workers/new');
    await fillIn({ name: 'Away', phone: '03007770002', role: 'Finisher' });
    await userEvent.click(screen.getByLabelText('Available for new work'));
    await save();
    await waitFor(() => expect(posts).toEqual([{ name: 'Away', phone: '03007770002', role: 'finisher', available: false }]));
  });

  it('the role is chosen from cutter, stitcher, embroiderer and finisher', () => {
    fakeApi();
    renderAt('/workers/new');
    const options = within(screen.getByLabelText('Role')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Choose a role', 'Cutter', 'Stitcher', 'Embroiderer', 'Finisher']);
  });

  it('marks every missing detail next to its field and sends nothing', async () => {
    const { posts } = fakeApi();
    renderAt('/workers/new');
    await save();
    expect(screen.getByText('Name is required.')).toBeInTheDocument();
    expect(screen.getByText('Phone is required.')).toBeInTheDocument();
    expect(screen.getByText('Choose a role.')).toBeInTheDocument();
    expect(screen.getByLabelText('Role')).toHaveAttribute('aria-invalid', 'true');
    expect(posts).toEqual([]);
  });

  it('refuses a phone in the wrong format, as for customers', async () => {
    const { posts } = fakeApi();
    renderAt('/workers/new');
    await fillIn({ name: 'A', phone: '1234', role: 'Cutter' });
    await save();
    expect(screen.getByText('Phone must be 11 digits starting with 03, like 0321-4567890.')).toBeInTheDocument();
    expect(posts).toEqual([]);
  });

  it('a phone another worker has shows the message and whose it is', async () => {
    fakeApi({
      onPost: () => json(409, { error: 'A worker with this phone number already exists.', worker_id: 1, worker_name: 'Rashid' }),
    });
    renderAt('/workers/new');
    await fillIn({ name: 'A', phone: '0300-0000201', role: 'Cutter' });
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A worker with this phone number already exists. It belongs to Rashid.',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Add a worker' })).toBeInTheDocument();
  });

  it('clicking Save twice sends only one request', async () => {
    let answer;
    const { posts } = fakeApi({ onPost: () => new Promise((resolve) => (answer = resolve)) });
    renderAt('/workers/new');
    await fillIn({ name: 'Once', phone: '03007770003', role: 'Cutter' });
    const button = screen.getByRole('button', { name: 'Save' });
    await userEvent.click(button);
    await userEvent.click(button);
    expect(posts).toHaveLength(1);
    answer(json(201, { worker_id: 7 }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Workers' })).toBeInTheDocument();
  });

  it('Cancel goes back to the list and sends nothing', async () => {
    const { posts } = fakeApi();
    renderAt('/workers/new');
    await fillIn({ name: 'Not Saved' });
    await userEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Workers' })).toBeInTheDocument();
    expect(screen.queryByText(/was added/)).not.toBeInTheDocument();
    expect(posts).toEqual([]);
  });
});
