// US-6.1: book a new order, from the customer profile or from Orders →
// New order. The API is replaced with fake replies.

import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App.jsx';
import { healthy, json, mockFetch } from '../test/fetch.js';

// Today on this computer, as the form works it out.
const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const TODAY = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const DELIVERY = '2099-01-15';

const BILAL = {
  customer_id: 4,
  name: 'Bilal Ahmed',
  main_account_id: null,
  main_account_name: null,
  phone: '03214567890',
  address: 'House 12, Model Town',
  date_registered: '2026-11-05',
  family: [{ customer_id: 5, name: 'Ali Ahmed', order_count: 0 }],
  orders: [],
  measurements: [
    {
      garment_type_id: 2,
      type_name: 'Kurta',
      date_recorded: '2026-11-20',
      values: [
        { garment_measurement_id: 11, measurement_name: 'Length', value: 107, unit: 'cm', date_recorded: '2026-11-01' },
        { garment_measurement_id: 12, measurement_name: 'Chest', value: 40.5, unit: 'in', date_recorded: '2026-11-20' },
      ],
    },
  ],
};
const ALI = {
  ...BILAL,
  customer_id: 5,
  name: 'Ali Ahmed',
  main_account_id: 4,
  main_account_name: 'Bilal Ahmed',
  family: [],
  measurements: [],
};

const TYPES = [
  { garment_type_id: 2, type_name: 'Kurta', measurement_count: 2, option_count: 4 },
  { garment_type_id: 3, type_name: 'Trouser', measurement_count: 2, option_count: 0 },
];
const TYPE_DETAILS = {
  2: {
    ...TYPES[0],
    measurements: [],
    categories: [
      {
        category: 'Collar',
        options: [
          { option_id: 21, option_name: 'Band', uses: 0 },
          { option_id: 22, option_name: 'Shirt collar', uses: 0 },
        ],
      },
      {
        category: 'Cuff',
        options: [
          { option_id: 23, option_name: 'Round', uses: 0 },
          { option_id: 24, option_name: 'Square', uses: 0 },
        ],
      },
    ],
  },
  3: { ...TYPES[1], measurements: [], categories: [] },
};

const SEARCH = {
  '0321': [
    {
      customer_id: 4,
      name: 'Bilal Ahmed',
      phone: '03214567890',
      main_account_id: null,
      main_account_name: null,
      order_count: 0,
      family: [{ customer_id: 5, name: 'Ali Ahmed', order_count: 0 }],
    },
  ],
  Ali: [
    {
      customer_id: 5,
      name: 'Ali Ahmed',
      phone: '03214567890',
      main_account_id: 4,
      main_account_name: 'Bilal Ahmed',
      order_count: 0,
      family: [],
    },
  ],
};

// A fake API. Returns the POST bodies sent. After a booking, the
// customer's profile lists the new order as booked.
function fakeApi({ onPost = () => json(201, { order_id: 31 }), types = TYPES } = {}) {
  const posts = [];
  const booked = {};
  mockFetch(async (url, options) => {
    if (url === '/api/health') return healthy();
    if (url === '/api/orders' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      posts.push(body);
      const reply = await onPost(body);
      if (reply.status === 201) {
        booked[body.customer_id] = {
          order_id: 31,
          order_type: 'new',
          order_date: body.order_date,
          delivery_date: body.delivery_date,
          status: 'booked',
          payment_status: body.payment_status,
          total_price: body.total_price,
          number_of_garments: body.garments.length,
        };
      }
      return reply;
    }
    const search = url.match(/^\/api\/customers\?q=(.*)$/);
    if (search) return json(200, SEARCH[decodeURIComponent(search[1])] ?? []);
    const person = { '/api/customers/4': BILAL, '/api/customers/5': ALI }[url];
    if (person) return json(200, { ...person, orders: booked[person.customer_id] ? [booked[person.customer_id]] : [] });
    if (url === '/api/garment-types') return json(200, types);
    const type = url.match(/^\/api\/garment-types\/(\d+)$/);
    if (type && TYPE_DETAILS[type[1]]) return json(200, TYPE_DETAILS[type[1]]);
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

const fabric = (n) => screen.getByRole('group', { name: `Fabric ${n}` });
const garment = (n) => screen.getByRole('group', { name: `Garment ${n}` });
const typeIn = async (element, text) => {
  await userEvent.clear(element);
  await userEvent.type(element, text);
};
const setDate = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const book = () => userEvent.click(screen.getByRole('button', { name: 'Book order' }));

async function openForm(customerId = 4) {
  renderAt(`/orders/new?customer=${customerId}`);
  await screen.findByRole('group', { name: 'Garment 1' });
}

async function fillFabric(n, type, colour) {
  await typeIn(within(fabric(n)).getByLabelText('Type'), type);
  await typeIn(within(fabric(n)).getByLabelText('Colour'), colour);
}

// The smallest complete order: one fabric, one Kurta, a date and a price.
async function fillSimpleOrder() {
  await fillFabric(1, 'Lawn', 'White');
  await userEvent.selectOptions(within(garment(1)).getByLabelText('Garment type'), 'Kurta');
  setDate('Delivery date', DELIVERY);
  await typeIn(screen.getByLabelText('Price (Rs)'), '4500');
}

describe('choosing the customer', () => {
  it('New order on the profile opens the form for that customer', async () => {
    fakeApi();
    renderAt('/customers/4');
    await userEvent.click(await screen.findByRole('link', { name: 'New order' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'New order' })).toBeInTheDocument();
    expect(await screen.findByRole('group', { name: 'Garment 1' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bilal Ahmed' })).toHaveAttribute('href', '/customers/4');
    expect(screen.getByRole('link', { name: 'Choose another customer' })).toHaveAttribute('href', '/orders/new');
  });

  it('Orders → New order finds the customer by phone or name; a family member is chosen on their own', async () => {
    const { posts } = fakeApi();
    renderAt('/orders');
    await userEvent.click(await screen.findByRole('link', { name: '+ New order' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'New order' })).toBeInTheDocument();
    // Nothing is listed until the tailor searches.
    expect(screen.queryByRole('list', { name: 'Choose the customer' })).not.toBeInTheDocument();

    const box = screen.getByLabelText('Find the customer by phone number or name');
    await userEvent.type(box, '0321{Enter}');
    const list = await screen.findByRole('list', { name: 'Choose the customer' });
    expect(within(list).getByRole('link', { name: 'Bilal Ahmed' })).toHaveAttribute('href', '/orders/new?customer=4');
    expect(within(list).getByText('0321-4567890')).toBeInTheDocument();
    const family = within(list).getByRole('list', { name: 'Family members of Bilal Ahmed' });

    // Ali, a family member of Bilal, gets an order of his own.
    await userEvent.click(within(family).getByRole('link', { name: 'Ali Ahmed' }));
    expect(await screen.findByRole('group', { name: 'Garment 1' })).toBeInTheDocument();
    expect(screen.getByText(/family member of Bilal Ahmed/)).toBeInTheDocument();
    await fillSimpleOrder();
    await book();
    expect(await screen.findByText('Order 31 booked.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Ali Ahmed' })).toBeInTheDocument();
    expect(posts.map((p) => p.customer_id)).toEqual([5]);
  });

  it('a name search lists each person; with no match, it offers to register the customer', async () => {
    fakeApi();
    renderAt('/orders/new?q=Ali');
    const list = await screen.findByRole('list', { name: 'Choose the customer' });
    expect(within(list).getByRole('link', { name: 'Ali Ahmed' })).toHaveAttribute('href', '/orders/new?customer=5');
    expect(within(list).getByText('Family member of Bilal Ahmed')).toBeInTheDocument();

    const box = screen.getByLabelText('Find the customer by phone number or name');
    await typeIn(box, 'Zara{Enter}');
    expect(await screen.findByText('No customer found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+ Register new customer' })).toHaveAttribute(
      'href',
      '/customers/new?name=Zara',
    );
  });

  it('an unknown customer shows "not found"; with no garment types, it says to add them', async () => {
    fakeApi();
    const { unmount } = renderAt('/orders/new?customer=77');
    expect(await screen.findByRole('heading', { level: 1, name: 'Customer not found' })).toBeInTheDocument();
    unmount();

    fakeApi({ types: [] });
    renderAt('/orders/new?customer=4');
    expect(await screen.findByText('No garment types yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+ Add garment type' })).toHaveAttribute('href', '/garment-types/new');
  });
});

describe('the order form', () => {
  it('books an order with fabrics, garments, options, notes, dates, price and payment; the profile shows it booked', async () => {
    const { posts } = fakeApi();
    await openForm();
    await fillFabric(1, ' Lawn ', 'White');
    await userEvent.click(screen.getByRole('button', { name: '+ Add fabric' }));
    await fillFabric(2, 'Cotton', 'Navy blue');

    // Garment 1: a Kurta from fabric 1, with a collar and a cuff, and notes.
    const first = garment(1);
    await userEvent.selectOptions(within(first).getByLabelText('Garment type'), 'Kurta');
    expect(within(first).getByLabelText('Fabric')).toHaveDisplayValue('Fabric 1: Lawn, White');
    const options = await within(first).findByRole('group', { name: 'Design options for garment 1' });
    await userEvent.selectOptions(within(options).getByLabelText('Collar'), 'Band');
    await userEvent.selectOptions(within(options).getByLabelText('Cuff'), 'Round');
    await userEvent.type(within(first).getByLabelText('Notes (optional)'), ' Loose fit ');

    // Garment 2: a Trouser from fabric 2, with no options (decision D2).
    await userEvent.click(screen.getByRole('button', { name: '+ Add garment' }));
    await userEvent.selectOptions(within(garment(2)).getByLabelText('Garment type'), 'Trouser');
    await userEvent.selectOptions(within(garment(2)).getByLabelText('Fabric'), 'Fabric 2: Cotton, Navy blue');

    setDate('Delivery date', DELIVERY);
    await typeIn(screen.getByLabelText('Price (Rs)'), '9500');
    await userEvent.selectOptions(screen.getByLabelText('Payment'), 'Advance paid');
    await book();

    expect(await screen.findByText('Order 31 booked.')).toBeInTheDocument();
    expect(posts).toEqual([
      {
        customer_id: 4,
        order_date: TODAY,
        delivery_date: DELIVERY,
        total_price: 9500,
        payment_status: 'advance',
        fabrics: [
          { fabric_type: 'Lawn', color: 'White' },
          { fabric_type: 'Cotton', color: 'Navy blue' },
        ],
        garments: [
          { garment_type_id: 2, fabric_index: 0, option_ids: [21, 23], notes: 'Loose fit' },
          { garment_type_id: 3, fabric_index: 1, option_ids: [], notes: '' },
        ],
      },
    ]);
    // The profile lists the new order as booked.
    const orders = screen.getByRole('region', { name: 'Orders' });
    expect(within(orders).getByText('Order 31')).toBeInTheDocument();
    expect(within(orders).getByText('Booked')).toBeInTheDocument();
  });

  it("each category has at most one option, none is fine, and changing the type clears the options", async () => {
    const { posts } = fakeApi();
    await openForm();
    await fillSimpleOrder();
    const options = await within(garment(1)).findByRole('group', { name: 'Design options for garment 1' });
    const collar = within(options).getByLabelText('Collar');
    expect(collar).toHaveDisplayValue('None');
    await userEvent.selectOptions(collar, 'Band');
    await userEvent.selectOptions(collar, 'Shirt collar'); // replaces Band
    await userEvent.selectOptions(within(options).getByLabelText('Cuff'), 'Square');
    await userEvent.selectOptions(within(options).getByLabelText('Cuff'), 'None');

    // A Trouser has no options; back to Kurta, nothing is chosen.
    await userEvent.selectOptions(within(garment(1)).getByLabelText('Garment type'), 'Trouser');
    expect(within(garment(1)).queryByRole('group', { name: 'Design options for garment 1' })).not.toBeInTheDocument();
    await userEvent.selectOptions(within(garment(1)).getByLabelText('Garment type'), 'Kurta');
    const again = await within(garment(1)).findByRole('group', { name: 'Design options for garment 1' });
    expect(within(again).getByLabelText('Collar')).toHaveDisplayValue('None');
    await userEvent.selectOptions(within(again).getByLabelText('Collar'), 'Shirt collar');
    await book();
    await screen.findByText('Order 31 booked.');
    expect(posts[0].garments).toEqual([{ garment_type_id: 2, fabric_index: 0, option_ids: [22], notes: '' }]);
  });

  it("shows the customer's latest measurements for each chosen type, or a warning when none are recorded", async () => {
    fakeApi();
    await openForm();
    expect(screen.queryByText(/measurements/i)).not.toBeInTheDocument();

    await userEvent.selectOptions(within(garment(1)).getByLabelText('Garment type'), 'Kurta');
    const kurta = within(garment(1)).getByLabelText('Latest Kurta measurements');
    expect(within(garment(1)).getByText('Latest Kurta measurements, last recorded 20 Nov 2026')).toBeInTheDocument();
    expect([...kurta.querySelectorAll('div')].map((row) => row.textContent)).toEqual(['Length107 cm', 'Chest40.5 in']);

    await userEvent.click(screen.getByRole('button', { name: '+ Add garment' }));
    await userEvent.selectOptions(within(garment(2)).getByLabelText('Garment type'), 'Trouser');
    expect(within(garment(2)).getByText('No Trouser measurements recorded for Bilal Ahmed yet. Record them before cutting starts.')).toHaveClass('warning');
  });

  it('checks every field before sending: fabrics, garments, every fabric used, dates and price', async () => {
    const { posts } = fakeApi();
    await openForm();
    await book();
    expect(screen.getByRole('alert')).toHaveTextContent('Some details are missing or wrong. Each one is marked above.');
    for (const message of [
      'Fabric 1 type is required.',
      'Fabric 1 colour is required.',
      'Choose a type for garment 1.',
      'Delivery date is required.',
      'Enter the price.',
    ]) {
      expect(screen.getByText(message)).toBeInTheDocument();
    }
    expect(within(fabric(1)).getByLabelText('Type')).toHaveAccessibleDescription('Fabric 1 type is required.');
    expect(within(fabric(1)).getByLabelText('Type')).toHaveAttribute('aria-invalid', 'true');
    expect(posts).toEqual([]);

    await fillSimpleOrder();
    // A second fabric no garment uses.
    await userEvent.click(screen.getByRole('button', { name: '+ Add fabric' }));
    await fillFabric(2, 'Silk', 'Red');
    await book();
    expect(
      within(fabric(2)).getByText("Fabric 2 (Silk, Red) isn't used by any garment. Choose it for a garment, or remove it."),
    ).toBeInTheDocument();
    expect(posts).toEqual([]);

    // Removing fabric 1 leaves garment 1 without a fabric.
    await userEvent.click(screen.getByRole('button', { name: 'Remove fabric 1' }));
    expect(screen.queryByRole('group', { name: 'Fabric 2' })).not.toBeInTheDocument();
    expect(within(garment(1)).getByLabelText('Fabric')).toHaveDisplayValue('Choose a fabric');
    await book();
    expect(screen.getByText('Choose a fabric for garment 1.')).toBeInTheDocument();
    await userEvent.selectOptions(within(garment(1)).getByLabelText('Fabric'), 'Fabric 1: Silk, Red');

    const price = screen.getByLabelText('Price (Rs)');
    for (const [typed, message] of [
      ['-5', "The price can't be negative."],
      ['abc', 'The price must be a number, like 4500.'],
      ['4,500', 'The price must be a number, like 4500.'],
      ['12.345', 'The price can have at most 2 decimal places.'],
      ['100000000', 'The price must be less than 100,000,000.'],
    ]) {
      await typeIn(price, typed);
      await book();
      expect(price).toHaveAccessibleDescription(message);
    }
    expect(posts).toEqual([]);

    await typeIn(price, '0');
    await book();
    await screen.findByText('Order 31 booked.');
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ total_price: 0, fabrics: [{ fabric_type: 'Silk', color: 'Red' }] });
  });

  it("the order date defaults to today and can be changed; the delivery date can't be before it", async () => {
    const { posts } = fakeApi();
    await openForm();
    expect(screen.getByLabelText('Order date')).toHaveValue(TODAY);
    expect(screen.getByLabelText('Delivery date')).toHaveAttribute('min', TODAY);
    await fillSimpleOrder();

    setDate('Order date', '2098-06-10');
    setDate('Delivery date', '2098-06-09');
    await book();
    expect(screen.getByLabelText('Delivery date')).toHaveAccessibleDescription(
      'The delivery date must be on or after the order date.',
    );
    expect(posts).toEqual([]);

    setDate('Order date', '');
    await book();
    expect(screen.getByText('Order date is required.')).toBeInTheDocument();

    // The same day is fine.
    setDate('Order date', '2098-06-09');
    await book();
    await screen.findByText('Order 31 booked.');
    expect(posts[0]).toMatchObject({ order_date: '2098-06-09', delivery_date: '2098-06-09', payment_status: 'unpaid' });
  });

  it("the API's refusal is shown in its words; nothing is booked and the form keeps its values", async () => {
    let refuse = true;
    const { posts } = fakeApi({
      onPost: () => (refuse ? json(409, { error: "This garment can't be added." }) : json(201, { order_id: 31 })),
    });
    await openForm();
    await fillSimpleOrder();
    await book();
    expect(await screen.findByRole('alert')).toHaveTextContent("This garment can't be added.");
    expect(screen.getByRole('heading', { level: 1, name: 'New order' })).toBeInTheDocument();
    expect(within(fabric(1)).getByLabelText('Type')).toHaveValue('Lawn');
    expect(screen.getByLabelText('Price (Rs)')).toHaveValue('4500');

    // Trying again works.
    refuse = false;
    await book();
    expect(await screen.findByText('Order 31 booked.')).toBeInTheDocument();
    expect(posts).toHaveLength(2);
  });

  it('clicking Book order twice books one order', async () => {
    let answer;
    const { posts } = fakeApi({ onPost: () => new Promise((resolve) => (answer = resolve)) });
    await openForm();
    await fillSimpleOrder();
    await book();
    expect(screen.getByRole('button', { name: 'Booking…' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Booking…' }));
    expect(posts).toHaveLength(1);
    answer(json(201, { order_id: 31 }));
    expect(await screen.findByText('Order 31 booked.')).toBeInTheDocument();
  });

  it('two submits in the same moment (Enter pressed twice) book one order', async () => {
    let answer;
    const { posts } = fakeApi({ onPost: () => new Promise((resolve) => (answer = resolve)) });
    await openForm();
    await fillSimpleOrder();
    const form = screen.getByLabelText('Price (Rs)').closest('form');
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(posts).toHaveLength(1);
    answer(json(201, { order_id: 31 }));
    expect(await screen.findByText('Order 31 booked.')).toBeInTheDocument();
  });

  it('Cancel goes back to the customer and books nothing', async () => {
    const { posts } = fakeApi();
    await openForm();
    await fillSimpleOrder();
    await userEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Bilal Ahmed' })).toBeInTheDocument();
    expect(screen.queryByText(/booked\./)).not.toBeInTheDocument();
    expect(posts).toEqual([]);
  });
});
