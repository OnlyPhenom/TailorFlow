// US-5.1 and US-5.2: searching the workers list and adding a worker. The
// API is replaced with fake replies.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

const RASHID = {
  worker_id: 1,
  name: 'Rashid',
  phone: '03000000201',
  role: 'stitcher',
  available: true,
  current_garments: 1,
};
const NADEEM = {
  worker_id: 3,
  name: 'Nadeem',
  phone: '03000000203',
  role: 'embroiderer',
  available: false,
  current_garments: 0,
};
const IMRAN = { worker_id: 2, name: 'Imran', phone: '03000000202', role: 'cutter', available: true, current_garments: 3 };

// A fake API: GET /workers (with any search) is answered by `onGet(url)`,
// POST /workers by `onPost(body)`. Returns the searches and POST bodies sent.
function fakeApi({
  list = [NADEEM, RASHID],
  onGet = () => json(200, list),
  onPost = () => json(201, { worker_id: 6 }),
} = {}) {
  const posts = [];
  const searches = [];
  mockFetch((url, options) => {
    if (url === '/api/health') return healthy();
    if (url === '/api/workers' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      posts.push(body);
      return onPost(body);
    }
    if (url === '/api/workers' || url.startsWith('/api/workers?')) {
      searches.push(url);
      return onGet(url);
    }
    return json(404, { error: 'Not found.' });
  });
  return { posts, searches };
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

const rowsShown = async () =>
  within(await screen.findByRole('list', { name: 'Workers' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);

describe('workers list', () => {
  it('lists every worker with phone, role, current garments and whether they are unavailable', async () => {
    const { searches } = fakeApi({ list: [IMRAN, NADEEM, RASHID] });
    renderAt('/workers');
    expect(await rowsShown()).toEqual([
      'Imran0300-0000202CutterWorking on 3 garments',
      'Nadeem0300-0000203EmbroidererNo current garmentsUnavailable',
      'Rashid0300-0000201StitcherWorking on 1 garment',
    ]);
    expect(screen.getByRole('status')).toHaveTextContent('3 workers');
    expect(searches).toEqual(['/api/workers']);
    expect(screen.getByRole('link', { name: '+ Add worker' })).toHaveAttribute('href', '/workers/new');
  });

  it('with no workers yet, it says so', async () => {
    fakeApi({ list: [] });
    renderAt('/workers');
    expect(await screen.findByText('No workers yet')).toBeInTheDocument();
  });
});

describe('search workers', () => {
  it('one box searches by name or phone; the words typed are sent as they are', async () => {
    const { searches } = fakeApi({ onGet: (url) => json(200, url.includes('q=') ? [RASHID] : [NADEEM, RASHID]) });
    renderAt('/workers');
    expect(screen.getByLabelText('Name or phone number')).toHaveAttribute('type', 'search');
    await rowsShown();

    await userEvent.type(screen.getByLabelText('Name or phone number'), '  ras ');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 worker found'));
    expect(await rowsShown()).toEqual(['Rashid0300-0000201StitcherWorking on 1 garment']);

    await userEvent.clear(screen.getByLabelText('Name or phone number'));
    await userEvent.type(screen.getByLabelText('Name or phone number'), '0300-0000 201{Enter}');
    await waitFor(() => expect(searches).toHaveLength(3));
    expect(searches).toEqual(['/api/workers', '/api/workers?q=ras', '/api/workers?q=0300-0000+201']);
  });

  it('role and availability filter the list as soon as they are chosen, with the words in the box', async () => {
    const { searches } = fakeApi();
    renderAt('/workers');
    await rowsShown();
    const role = screen.getByLabelText('Role');
    expect(within(role).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Any role',
      'Cutter',
      'Stitcher',
      'Embroiderer',
      'Finisher',
    ]);
    const availability = screen.getByLabelText('Availability');
    expect(within(availability).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Anyone',
      'Available',
      'Unavailable',
    ]);

    await userEvent.type(screen.getByLabelText('Name or phone number'), 'a');
    await userEvent.selectOptions(role, 'Stitcher');
    await userEvent.selectOptions(availability, 'Unavailable');
    await userEvent.selectOptions(role, 'Any role');
    await waitFor(() => expect(searches).toHaveLength(4));
    expect(searches).toEqual([
      '/api/workers',
      '/api/workers?q=a&role=stitcher',
      '/api/workers?q=a&role=stitcher&available=false',
      '/api/workers?q=a&available=false',
    ]);
  });

  it('a search kept in the address is shown in the box and filters, and searched again', async () => {
    const { searches } = fakeApi({ list: [RASHID] });
    renderAt('/workers?q=ras&role=stitcher&available=true');
    expect(await rowsShown()).toEqual(['Rashid0300-0000201StitcherWorking on 1 garment']);
    expect(screen.getByLabelText('Name or phone number')).toHaveValue('ras');
    expect(screen.getByLabelText('Role')).toHaveValue('stitcher');
    expect(screen.getByLabelText('Availability')).toHaveValue('true');
    expect(searches).toEqual(['/api/workers?q=ras&role=stitcher&available=true']);
  });

  it('when nothing matches, it says so and can show every worker again', async () => {
    const { searches } = fakeApi({ onGet: (url) => json(200, url === '/api/workers' ? [NADEEM, RASHID] : []) });
    renderAt('/workers?q=zz&role=cutter');
    expect(await screen.findByText('No worker found')).toBeInTheDocument();
    expect(screen.getByText('Nothing matches “zz” with these filters.')).toBeInTheDocument();
    expect(screen.queryByText('No workers yet')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: 'Show every worker' }));
    expect(await rowsShown()).toHaveLength(2);
    expect(screen.getByLabelText('Name or phone number')).toHaveValue('');
    expect(screen.getByLabelText('Role')).toHaveValue('');
    expect(searches).toEqual(['/api/workers?q=zz&role=cutter', '/api/workers']);
  });

  it('filters alone, with nothing matching, say so without quoting a search', async () => {
    fakeApi({ list: [] });
    renderAt('/workers?available=false');
    expect(await screen.findByText('Nobody matches these filters.')).toBeInTheDocument();
  });

  it("the API's refusal of a filter is shown in its words", async () => {
    fakeApi({ onGet: () => json(400, { error: 'Role must be cutter, stitcher, embroiderer or finisher.' }) });
    renderAt('/workers?role=tailor');
    expect(await screen.findByRole('alert')).toHaveTextContent('Role must be cutter, stitcher, embroiderer or finisher.');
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
    expect(await screen.findByText('Faisal Khan was added.')).toHaveAttribute('role', 'status');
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
