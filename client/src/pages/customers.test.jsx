// US-2.1: register a customer, or a family member of one, and open the
// new customer's profile. The API is replaced with fake replies.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { formatDate, formatPhone, isPhone } from '../format.js';
import { healthy, json, mockFetch } from '../test/fetch.js';

const BILAL = {
  customer_id: 4,
  name: 'Bilal Ahmed',
  main_account_id: null,
  main_account_name: null,
  phone: '03214567890',
  address: 'House 12, Model Town',
  date_registered: '2026-11-05',
};
const ZAIN = {
  customer_id: 11,
  name: 'Zain Ahmed',
  main_account_id: 4,
  main_account_name: 'Bilal Ahmed',
  phone: '03214567890',
  address: 'House 12, Model Town',
  date_registered: '2026-12-05',
};

// A fake API: GET /customers/:id from `customers`, POST /customers answered
// by `onPost(body)`. Returns the list of POST bodies sent.
function fakeApi({ customers = [BILAL, ZAIN], onPost = () => json(201, { customer_id: 12 }) } = {}) {
  const posts = [];
  const fetchMock = mockFetch((url, options) => {
    if (url === '/api/health') return healthy();
    if (url === '/api/customers' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      posts.push(body);
      return onPost(body);
    }
    const id = Number(url.match(/^\/api\/customers\/(\d+)$/)?.[1]);
    const customer = customers.find((c) => c.customer_id === id);
    return customer ? json(200, customer) : json(404, { error: 'Customer not found.' });
  });
  return { posts, fetchMock };
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

async function fillIn(user, { name, phone, address }) {
  if (name) await user.type(screen.getByLabelText('Name'), name);
  if (phone) await user.type(screen.getByLabelText('Phone'), phone);
  if (address) await user.type(screen.getByLabelText('Address'), address);
}

describe('format helpers', () => {
  it('shows phones as 0321-4567890 and dates as 5 Dec 2026', () => {
    expect(formatPhone('03214567890')).toBe('0321-4567890');
    expect(formatDate('2026-12-05')).toBe('5 Dec 2026');
  });

  it('accepts a phone with or without the dash, and nothing else', () => {
    expect(isPhone('03214567890')).toBe(true);
    expect(isPhone(' 0321-4567890 ')).toBe(true);
    expect(isPhone('0321 4567890')).toBe(false);
    expect(isPhone('3214567890')).toBe(false);
    expect(isPhone('0321-456789')).toBe(false);
  });
});

describe('register a customer', () => {
  it('the Customers page has a Register customer button', async () => {
    fakeApi();
    renderAt('/customers');
    await userEvent.click(screen.getByRole('link', { name: '+ Register customer' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Register customer' })).toBeInTheDocument();
  });

  it('says which fields are missing, next to each one, and sends nothing', async () => {
    const { posts } = fakeApi();
    renderAt('/customers/new');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Name is required.');
    expect(screen.getByLabelText('Phone')).toHaveAccessibleDescription('For example 0321-4567890 Phone is required.');
    expect(screen.getByLabelText('Address')).toHaveAccessibleDescription('Address is required.');
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(posts).toHaveLength(0);
  });

  it('only the missing field is marked', async () => {
    fakeApi();
    renderAt('/customers/new');
    await fillIn(userEvent, { name: 'Hamza', address: 'Street 1' });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Phone is required.')).toBeInTheDocument();
    expect(screen.queryByText('Name is required.')).not.toBeInTheDocument();
    expect(screen.queryByText('Address is required.')).not.toBeInTheDocument();
  });

  it('refuses a phone in the wrong format', async () => {
    const { posts } = fakeApi();
    renderAt('/customers/new');
    await fillIn(userEvent, { name: 'Hamza', phone: '1234', address: 'Street 1' });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Phone must be 11 digits starting with 03, like 0321-4567890.')).toBeInTheDocument();
    expect(posts).toHaveLength(0);
  });

  it('saves, then opens the new profile with the phone shown as 0321-4567890', async () => {
    const hamza = { ...BILAL, customer_id: 12, name: 'Hamza Tariq', phone: '03005550001', date_registered: '2026-12-05' };
    const { posts } = fakeApi({ customers: [hamza] });
    renderAt('/customers/new');
    await fillIn(userEvent, { name: 'Hamza Tariq', phone: '0300-5550001', address: 'House 12, Model Town' });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Hamza Tariq' })).toBeInTheDocument();
    expect(posts).toEqual([{ name: 'Hamza Tariq', phone: '0300-5550001', address: 'House 12, Model Town' }]);
    expect(screen.getByText('0300-5550001')).toBeInTheDocument();
    expect(screen.getByText('5 Dec 2026')).toBeInTheDocument();
  });

  it('clicking Save twice sends only one request', async () => {
    let answer;
    const { posts } = fakeApi({
      onPost: () => new Promise((resolve) => (answer = resolve)),
    });
    renderAt('/customers/new');
    await fillIn(userEvent, { name: 'Hamza', phone: '03005550001', address: 'Street 1' });

    const save = screen.getByRole('button', { name: 'Save' });
    await userEvent.dblClick(save);
    await userEvent.click(save);
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(posts).toHaveLength(1);

    answer(json(201, { customer_id: 4 }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Bilal Ahmed' })).toBeInTheDocument();
    expect(posts).toHaveLength(1);
  });

  it('a duplicate phone shows the message, a link to that customer and the family-member option', async () => {
    fakeApi({
      onPost: () =>
        json(409, {
          error: 'A customer with this phone number already exists.',
          customer_id: 4,
          customer_name: 'Bilal Ahmed',
        }),
    });
    renderAt('/customers/new');
    await fillIn(userEvent, { name: 'Zain', phone: '0321-4567890', address: 'Street 1' });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('A customer with this phone number already exists.');
    expect(within(alert).getByRole('link', { name: 'Bilal Ahmed' })).toHaveAttribute('href', '/customers/4');
    expect(within(alert).getByRole('link', { name: 'add them as a family member of Bilal Ahmed' })).toHaveAttribute(
      'href',
      '/customers/new?main=4',
    );
    // The form can be saved again after the problem is fixed.
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it("shows any other message from the API in the API's words", async () => {
    fakeApi({ onPost: () => json(400, { error: 'Name must be at most 100 characters.' }) });
    renderAt('/customers/new');
    await fillIn(userEvent, { name: 'Hamza', phone: '03005550001', address: 'Street 1' });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Name must be at most 100 characters.');
  });
});

describe('add a family member', () => {
  it("asks only for the name, says whose phone and address they use, and saves to that main account", async () => {
    const { posts } = fakeApi({ onPost: () => json(201, { customer_id: 11 }) });
    renderAt('/customers/new?main=4');

    expect(await screen.findByRole('heading', { level: 1, name: 'Add a family member' })).toBeInTheDocument();
    expect(screen.getByText(/They use Bilal Ahmed's phone \(0321-4567890\) and address/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Phone')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Address')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Name is required.')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Name'), 'Zain Ahmed');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Zain Ahmed' })).toBeInTheDocument();
    expect(posts).toEqual([{ main_account_id: 4, name: 'Zain Ahmed' }]);
  });

  it('a family member of a family member is sent to the main account instead', async () => {
    fakeApi();
    renderAt('/customers/new?main=11');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Zain Ahmed is a family member of Bilal Ahmed. Family members are added to the main account.',
    );
    expect(screen.getByRole('link', { name: "Add to Bilal Ahmed's family" })).toHaveAttribute(
      'href',
      '/customers/new?main=4',
    );
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  });
});

describe('customer profile', () => {
  it('a main account shows its details and an Add family member button', async () => {
    fakeApi();
    renderAt('/customers/4');
    expect(await screen.findByRole('heading', { level: 1, name: 'Bilal Ahmed' })).toBeInTheDocument();
    expect(screen.getByText('0321-4567890')).toBeInTheDocument();
    expect(screen.getByText('House 12, Model Town')).toBeInTheDocument();
    expect(screen.getByText('5 Nov 2026')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+ Add family member' })).toHaveAttribute('href', '/customers/new?main=4');
  });

  it('a family member links back to the main account, and has no Add family member button', async () => {
    fakeApi();
    renderAt('/customers/11');
    expect(await screen.findByRole('heading', { level: 1, name: 'Zain Ahmed' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bilal Ahmed' })).toHaveAttribute('href', '/customers/4');
    expect(screen.queryByRole('link', { name: '+ Add family member' })).not.toBeInTheDocument();
  });

  it('an unknown customer shows "Customer not found"', async () => {
    fakeApi();
    renderAt('/customers/999');
    expect(await screen.findByRole('heading', { level: 1, name: 'Customer not found' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('link', { name: 'Go to Customers' })).toHaveAttribute('href', '/customers'));
  });
});
