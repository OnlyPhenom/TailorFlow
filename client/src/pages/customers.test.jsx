// US-2.1: register a customer, or a family member of one, and open the
// new customer's profile. The API is replaced with fake replies.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { formatDate, formatMoney, formatPhone, isPhone } from '../format.js';
import { healthy, json, mockFetch } from '../test/fetch.js';

const BILAL = {
  customer_id: 4,
  name: 'Bilal Ahmed',
  main_account_id: null,
  main_account_name: null,
  phone: '03214567890',
  address: 'House 12, Model Town',
  date_registered: '2026-11-05',
  family: [{ customer_id: 11, name: 'Zain Ahmed', order_count: 0 }],
  orders: [],
  measurements: [],
};
const ZAIN = {
  customer_id: 11,
  name: 'Zain Ahmed',
  main_account_id: 4,
  main_account_name: 'Bilal Ahmed',
  phone: '03214567890',
  address: 'House 12, Model Town',
  date_registered: '2026-12-05',
  family: [],
  orders: [],
  measurements: [],
};

// A fake API: GET /customers/:id from `customers`, POST /customers answered
// by `onPost(body)`, PUT /customers/:id by `onPut(id, body)`, searches by
// `onSearch(q)`. Returns the POST and PUT bodies sent and the searches made.
function fakeApi({
  customers = [BILAL, ZAIN],
  onPost = () => json(201, { customer_id: 12 }),
  onPut = (id) => json(200, { customer_id: id }),
  onSearch = () => json(200, []),
} = {}) {
  const posts = [];
  const puts = [];
  const searches = [];
  const fetchMock = mockFetch((url, options) => {
    if (url === '/api/health') return healthy();
    if (url.startsWith('/api/customers?')) {
      const q = new URLSearchParams(url.split('?')[1]).get('q');
      searches.push(q);
      return onSearch(q);
    }
    if (url === '/api/customers' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      posts.push(body);
      return onPost(body);
    }
    const id = Number(url.match(/^\/api\/customers\/(\d+)$/)?.[1]);
    if (options.method === 'PUT') {
      const body = JSON.parse(options.body);
      puts.push({ id, body });
      return onPut(id, body);
    }
    const customer = customers.find((c) => c.customer_id === id);
    return customer ? json(200, customer) : json(404, { error: 'Customer not found.' });
  });
  return { posts, puts, searches, fetchMock };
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

  it('shows money as Rs 2,500 or Rs 2,500.50', () => {
    expect(formatMoney(2500)).toBe('Rs 2,500');
    expect(formatMoney(2500.5)).toBe('Rs 2,500.50');
    expect(formatMoney(1234567)).toBe('Rs 1,234,567');
    expect(formatMoney(0)).toBe('Rs 0');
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
    const hamza = {
      ...BILAL,
      customer_id: 12,
      name: 'Hamza Tariq',
      phone: '03005550001',
      date_registered: '2026-12-05',
      family: [],
    };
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

// ---- US-2.3: profile -------------------------------------------------------

// Bilal with two family members, three orders (newest first, as the API
// sends them) and measurements for two garment types.
const BILAL_FULL = {
  ...BILAL,
  family: [
    { customer_id: 13, name: 'Owais Ahmed', order_count: 0 },
    { customer_id: 11, name: 'Zain Ahmed', order_count: 2 },
  ],
  orders: [
    {
      order_id: 9,
      order_type: 'alteration',
      order_date: '2026-12-01',
      delivery_date: '2026-12-08',
      status: 'booked',
      payment_status: 'unpaid',
      total_price: 500,
      number_of_garments: 1,
    },
    {
      order_id: 7,
      order_type: 'new',
      order_date: '2026-11-20',
      delivery_date: '2026-11-30',
      status: 'stitching',
      payment_status: 'advance',
      total_price: 2500.5,
      number_of_garments: 2,
    },
    {
      order_id: 2,
      order_type: 'new',
      order_date: '2026-11-05',
      delivery_date: '2026-11-15',
      status: 'delivered',
      payment_status: 'paid',
      total_price: 12000,
      number_of_garments: 3,
    },
  ],
  measurements: [
    {
      garment_type_id: 3,
      type_name: 'Kurta',
      date_recorded: '2026-11-29',
      values: [
        { garment_measurement_id: 11, measurement_name: 'Length', value: 41.25, unit: 'in', date_recorded: '2026-11-29' },
        { garment_measurement_id: 12, measurement_name: 'Chest', value: 96, unit: 'cm', date_recorded: '2026-11-10' },
      ],
    },
    {
      garment_type_id: 5,
      type_name: 'Trouser',
      date_recorded: '2026-10-05',
      values: [{ garment_measurement_id: 20, measurement_name: 'Length', value: 38, unit: 'in', date_recorded: '2026-10-05' }],
    },
  ],
};

describe('customer profile: family, orders and measurements', () => {
  it('has Edit, Record measurements and New order buttons for this customer', async () => {
    fakeApi({ customers: [BILAL_FULL, ZAIN] });
    renderAt('/customers/11');
    await screen.findByRole('heading', { level: 1, name: 'Zain Ahmed' });
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', '/customers/11/edit');
    expect(screen.getByRole('link', { name: 'Record measurements' })).toHaveAttribute(
      'href',
      '/customers/11/measurements/new',
    );
    expect(screen.getByRole('link', { name: 'New order' })).toHaveAttribute('href', '/orders/new?customer=11');
  });

  it('a main account lists its family members, each linked with their number of orders', async () => {
    fakeApi({ customers: [BILAL_FULL] });
    renderAt('/customers/4');
    const family = await screen.findByRole('region', { name: 'Family members' });
    const items = within(family).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['Owais Ahmed0 orders', 'Zain Ahmed2 orders']);
    expect(within(family).getByRole('link', { name: 'Zain Ahmed' })).toHaveAttribute('href', '/customers/11');
    expect(within(family).getByRole('link', { name: '+ Add family member' })).toHaveAttribute(
      'href',
      '/customers/new?main=4',
    );
  });

  it('a family member has no family section', async () => {
    fakeApi({ customers: [BILAL_FULL, ZAIN] });
    renderAt('/customers/11');
    await screen.findByRole('heading', { level: 1, name: 'Zain Ahmed' });
    expect(screen.queryByRole('region', { name: 'Family members' })).not.toBeInTheDocument();
  });

  it('lists orders newest first, each with its status, delivery date and payment', async () => {
    fakeApi({ customers: [BILAL_FULL] });
    renderAt('/customers/4');
    const orders = await screen.findByRole('region', { name: 'Orders' });
    const items = within(orders).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Order 9 (alteration)BookedDelivery 8 Dec 2026 · Unpaid, Rs 500 · Booked 1 Dec 2026',
      'Order 7StitchingDelivery 30 Nov 2026 · Advance paid, Rs 2,500.50 · Booked 20 Nov 2026',
      'Order 2DeliveredDelivery 15 Nov 2026 · Paid, Rs 12,000 · Booked 5 Nov 2026',
    ]);
  });

  it('shows the latest measurements grouped by garment type, each with its date', async () => {
    fakeApi({ customers: [BILAL_FULL] });
    renderAt('/customers/4');
    const section = await screen.findByRole('region', { name: 'Latest measurements' });
    expect(within(section).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Kurta · 29 Nov 2026',
      'Trouser · 5 Oct 2026',
    ]);
    const kurta = within(section).getByLabelText('Kurta measurements');
    expect(within(kurta).getByText('Length').nextSibling).toHaveTextContent(/^41\.25 in$/);
    // A value older than the rest of its group shows its own date.
    expect(within(kurta).getByText('Chest').nextSibling).toHaveTextContent('96 cm (10 Nov 2026)');
    const trouser = within(section).getByLabelText('Trouser measurements');
    expect(within(trouser).getByText('Length').nextSibling).toHaveTextContent(/^38 in$/);
  });

  it('says so when there are no family members, orders or measurements yet', async () => {
    fakeApi({ customers: [{ ...BILAL, family: [] }] });
    renderAt('/customers/4');
    expect(await screen.findByText('No family members yet.')).toBeInTheDocument();
    expect(screen.getByText('No orders yet.')).toBeInTheDocument();
    expect(screen.getByText('No measurements yet.')).toBeInTheDocument();
  });

  it('Record measurements and New order open pages that say they are still being built, with a way back', async () => {
    fakeApi({ customers: [BILAL_FULL] });
    renderAt('/customers/4');
    await userEvent.click(await screen.findByRole('link', { name: 'Record measurements' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Record measurements' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Back to the customer' }));
    await userEvent.click(await screen.findByRole('link', { name: 'New order' }));
    expect(screen.getByRole('heading', { level: 1, name: 'New order' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the customer' })).toHaveAttribute('href', '/customers/4');
  });
});

// ---- US-2.4: edit ----------------------------------------------------------

describe('edit a customer', () => {
  it('Edit opens the form filled in with the customer\'s details', async () => {
    fakeApi();
    renderAt('/customers/4');
    await userEvent.click(await screen.findByRole('link', { name: 'Edit' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Edit Bilal Ahmed' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Bilal Ahmed');
    expect(screen.getByLabelText('Phone')).toHaveValue('0321-4567890');
    expect(screen.getByLabelText('Address')).toHaveValue('House 12, Model Town');
  });

  it('saves the changes and opens the profile, which shows them', async () => {
    const customers = [BILAL, ZAIN];
    const { puts } = fakeApi({
      customers,
      onPut: (id, body) => {
        customers[0] = { ...BILAL, name: body.name, phone: body.phone.replace('-', ''), address: body.address };
        return json(200, { customer_id: id });
      },
    });
    renderAt('/customers/4/edit');
    const phone = await screen.findByLabelText('Phone');
    await userEvent.clear(phone);
    await userEvent.type(phone, '0333-1112223');
    await userEvent.clear(screen.getByLabelText('Address'));
    await userEvent.type(screen.getByLabelText('Address'), 'Flat 3, Gulberg');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Bilal Ahmed' })).toBeInTheDocument();
    expect(puts).toEqual([
      {
        id: 4,
        body: {
          name: 'Bilal Ahmed',
          phone: '0333-1112223',
          address: 'Flat 3, Gulberg',
          // What the form started with, so a change made meanwhile is noticed.
          original: { name: 'Bilal Ahmed', phone: '03214567890', address: 'House 12, Model Town' },
        },
      },
    ]);
    expect(screen.getByText('0333-1112223')).toBeInTheDocument();
    expect(screen.getByText('Flat 3, Gulberg')).toBeInTheDocument();
  });

  it('makes the same checks as registering, and sends nothing until they pass', async () => {
    const { puts } = fakeApi();
    renderAt('/customers/4/edit');
    await userEvent.clear(await screen.findByLabelText('Name'));
    const phone = screen.getByLabelText('Phone');
    await userEvent.clear(phone);
    await userEvent.type(phone, '1234');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Name is required.')).toBeInTheDocument();
    expect(screen.getByText('Phone must be 11 digits starting with 03, like 0321-4567890.')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(puts).toEqual([]);
  });

  it('a phone another customer has is refused, with a link to them and no family offer', async () => {
    fakeApi({
      onPut: () =>
        json(409, {
          error: 'A customer with this phone number already exists.',
          customer_id: 7,
          customer_name: 'Hamza Tariq',
        }),
    });
    renderAt('/customers/4/edit');
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('A customer with this phone number already exists.');
    expect(within(alert).getByRole('link', { name: 'Hamza Tariq' })).toHaveAttribute('href', '/customers/7');
    expect(within(alert).queryByRole('link', { name: /family member/ })).not.toBeInTheDocument();
    // Still on the form, with what was typed.
    expect(screen.getByRole('heading', { level: 1, name: 'Edit Bilal Ahmed' })).toBeInTheDocument();
  });

  it('Cancel goes back to the profile and changes nothing', async () => {
    const { puts } = fakeApi();
    renderAt('/customers/4/edit');
    await userEvent.type(await screen.findByLabelText('Name'), ' Junior');
    await userEvent.click(screen.getByRole('link', { name: 'Cancel' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Bilal Ahmed' })).toBeInTheDocument();
    expect(puts).toEqual([]);
  });

  it('a family member has only a Name field, and says where the phone and address are edited', async () => {
    const { puts } = fakeApi();
    renderAt('/customers/11/edit');
    expect(await screen.findByRole('heading', { level: 1, name: 'Edit Zain Ahmed' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Phone')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Address')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bilal Ahmed' })).toHaveAttribute('href', '/customers/4');

    const name = screen.getByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Zain Bilal');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(puts).toEqual([{ id: 11, body: { name: 'Zain Bilal', original: { name: 'Zain Ahmed' } } }]),
    );
  });

  it('if someone else changed the customer meanwhile, it says so and loads the latest details', async () => {
    const customers = [BILAL, ZAIN];
    let refuse = true;
    const { puts } = fakeApi({
      customers,
      onPut: (id) => {
        if (!refuse) return json(200, { customer_id: id });
        refuse = false;
        // Another tab saved a new address after this form was opened.
        customers[0] = { ...BILAL, address: 'Saved in another tab' };
        return json(409, {
          error:
            'Someone else changed this customer while you were editing. Load the latest details and make your change again.',
          changed: true,
        });
      },
    });
    renderAt('/customers/4/edit');
    const name = await screen.findByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Bilal A.');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Someone else changed this customer while you were editing.');
    await userEvent.click(within(alert).getByRole('button', { name: 'Load the latest details' }));

    // The form starts again with what is saved now.
    await waitFor(() => expect(screen.getByLabelText('Address')).toHaveValue('Saved in another tab'));
    expect(screen.getByLabelText('Name')).toHaveValue('Bilal Ahmed');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1].body.original).toEqual({
      name: 'Bilal Ahmed',
      phone: '03214567890',
      address: 'Saved in another tab',
    });
  });

  it('an unknown customer shows "Customer not found"', async () => {
    fakeApi();
    renderAt('/customers/999/edit');
    expect(await screen.findByRole('heading', { level: 1, name: 'Customer not found' })).toBeInTheDocument();
  });
});

// ---- US-2.2: search ---------------------------------------------------------

const BILAL_FAMILY = {
  customer_id: 4,
  name: 'Bilal Ahmed',
  phone: '03214567890',
  main_account_id: null,
  main_account_name: null,
  order_count: 2,
  family: [
    { customer_id: 11, name: 'Owais Ahmed', order_count: 0 },
    { customer_id: 12, name: 'Zain Ahmed', order_count: 1 },
  ],
};

describe('search customers', () => {
  it('opening Customers lists every customer (an empty search)', async () => {
    const { searches } = fakeApi({ onSearch: () => json(200, [BILAL_FAMILY]) });
    renderAt('/customers');
    expect(await screen.findByRole('link', { name: 'Bilal Ahmed' })).toBeInTheDocument();
    expect(searches).toEqual(['']);
    expect(screen.getByText('3 customers')).toBeInTheDocument();
  });

  it('one search box: what was typed is sent as it is, and kept in the address', async () => {
    const { searches } = fakeApi();
    renderAt('/customers');
    await userEvent.type(screen.getByRole('searchbox', { name: 'Phone number or name' }), ' 0321-45 ');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(searches.at(-1)).toBe('0321-45'));

    await userEvent.clear(screen.getByRole('searchbox'));
    await userEvent.type(screen.getByRole('searchbox'), 'bil{Enter}');
    await waitFor(() => expect(searches.at(-1)).toBe('bil'));
  });

  it('the search box follows the address, also after Back', async () => {
    const { searches } = fakeApi();
    function BackButton() {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => navigate(-1)}>
          Back
        </button>
      );
    }
    render(
      <MemoryRouter initialEntries={['/customers?q=bil']}>
        <App />
        <BackButton />
      </MemoryRouter>,
    );
    expect(screen.getByRole('searchbox')).toHaveValue('bil');
    await userEvent.clear(screen.getByRole('searchbox'));
    await userEvent.type(screen.getByRole('searchbox'), 'zain{Enter}');
    await waitFor(() => expect(searches.at(-1)).toBe('zain'));

    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.getByRole('searchbox')).toHaveValue('bil'));
  });

  it('a result shows the name, phone as 0321-4567890 and number of orders, with the family under the main account', async () => {
    fakeApi({ onSearch: () => json(200, [BILAL_FAMILY]) });
    renderAt('/customers?q=0321');

    const result = (await screen.findByRole('link', { name: 'Bilal Ahmed' })).closest('li');
    expect(result).toHaveTextContent('0321-4567890');
    expect(result).toHaveTextContent('2 orders');
    expect(screen.getByText('3 found for “0321”')).toBeInTheDocument();

    const family = within(result).getByRole('list', { name: 'Family members of Bilal Ahmed' });
    const members = within(family).getAllByRole('listitem');
    expect(members.map((m) => m.textContent)).toEqual(['Owais Ahmed0 orders', 'Zain Ahmed1 order']);
    expect(within(family).getByRole('link', { name: 'Zain Ahmed' })).toHaveAttribute('href', '/customers/12');
  });

  it('a family member found by name links to the main account', async () => {
    fakeApi({
      onSearch: () =>
        json(200, [{ ...ZAIN, customer_id: 12, order_count: 1, family: [] }]),
    });
    renderAt('/customers?q=zain');
    const result = (await screen.findByRole('link', { name: 'Zain Ahmed' })).closest('li');
    expect(result).toHaveTextContent('Family member of Bilal Ahmed');
    expect(within(result).getByRole('link', { name: 'Bilal Ahmed' })).toHaveAttribute('href', '/customers/4');
  });

  it('no match shows "No customer found" and a Register button filled in with the phone typed', async () => {
    fakeApi();
    renderAt('/customers?q=0321-999');
    expect(await screen.findByText('No customer found')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: '+ Register new customer' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Register customer' })).toBeInTheDocument();
    expect(screen.getByLabelText('Phone')).toHaveValue('0321-999');
    expect(screen.getByLabelText('Name')).toHaveValue('');
  });

  it('a phone searched with spaces is filled in without them, so the form accepts it', async () => {
    const { posts } = fakeApi();
    renderAt('/customers?q=0399%201234567');
    await userEvent.click(await screen.findByRole('link', { name: '+ Register new customer' }));
    expect(screen.getByLabelText('Phone')).toHaveValue('03991234567');

    await fillIn(userEvent, { name: 'Hamza', address: 'Street 1' });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(posts).toEqual([{ name: 'Hamza', phone: '03991234567', address: 'Street 1' }]));
  });

  it('no match for a name fills in the name instead', async () => {
    fakeApi();
    renderAt('/customers?q=Hamza%20Tariq');
    await userEvent.click(await screen.findByRole('link', { name: '+ Register new customer' }));
    expect(screen.getByLabelText('Name')).toHaveValue('Hamza Tariq');
    expect(screen.getByLabelText('Phone')).toHaveValue('');
  });

  it('with no customers at all, it says so and offers to register one', async () => {
    fakeApi();
    renderAt('/customers');
    expect(await screen.findByText('No customers yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+ Register new customer' })).toHaveAttribute('href', '/customers/new');
  });
});
