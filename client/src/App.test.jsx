import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { SERVER_DOWN_MESSAGE } from './api.js';
import { App } from './App.jsx';
import { healthy, json, mockFetch, unreachable } from './test/fetch.js';

// The API as the shell needs it: healthy, and no orders, customers, garment types or workers yet.
const LISTS = ['/api/orders', '/api/customers', '/api/garment-types', '/api/workers'];
const NO_ORDERS = { due_today: 0, due_this_week: 0, overdue: 0, ready: 0 };
function api(url) {
  if (url === '/api/orders/summary') return json(200, NO_ORDERS);
  return LISTS.some((path) => url.startsWith(path)) ? json(200, []) : healthy();
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const AREAS = [
  ['Home', '/'],
  ['Orders', '/orders'],
  ['Customers', '/customers'],
  ['Workers', '/workers'],
  ['Garment types', '/garment-types'],
];

describe('menu', () => {
  it('the sidebar links to every area', () => {
    mockFetch(api);
    renderAt('/');
    const menu = screen.getByRole('navigation', { name: 'Main menu' });
    const links = within(menu).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual(AREAS);
  });

  it('the phone bar has the first four areas, and More opens the rest', async () => {
    mockFetch(api);
    renderAt('/');
    const bar = screen.getByRole('navigation', { name: 'Phone menu' });
    expect(within(bar).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Home',
      'Orders',
      'Customers',
      'Workers',
    ]);

    const more = within(bar).getByRole('button', { name: 'More' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');

    // Choosing an area opens it and closes the More menu.
    await userEvent.click(within(bar).getByRole('link', { name: 'Garment types' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Garment types' })).toBeInTheDocument();
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveClass('active');
  });

  it('More closes with Escape, with a tap anywhere else, and when the open page is chosen again', async () => {
    mockFetch(api);
    renderAt('/garment-types');
    const bar = screen.getByRole('navigation', { name: 'Phone menu' });
    const more = within(bar).getByRole('button', { name: 'More' });

    await userEvent.click(more);
    await userEvent.keyboard('{Escape}');
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveFocus();

    await userEvent.click(more);
    await userEvent.click(screen.getByRole('heading', { level: 1, name: 'Garment types' }));
    expect(more).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(more);
    await userEvent.click(within(bar).getByRole('link', { name: 'Garment types' }));
    expect(more).toHaveAttribute('aria-expanded', 'false');
  });

  it('each area opens in one click and is marked as the current one', async () => {
    mockFetch(api);
    renderAt('/');
    const menu = screen.getByRole('navigation', { name: 'Main menu' });

    for (const [label] of AREAS) {
      await userEvent.click(within(menu).getByRole('link', { name: label }));
      expect(screen.getByRole('heading', { level: 1, name: label })).toBeInTheDocument();
      expect(within(menu).getByRole('link', { name: label })).toHaveClass('active');
      expect(within(menu).getAllByRole('link').filter((link) => link.classList.contains('active'))).toHaveLength(1);
    }
  });
});

describe('unknown address', () => {
  it('shows "Page not found" with a link back to Home', async () => {
    mockFetch(api);
    renderAt('/no-such-page');

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Go to Home' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
  });
});

describe('connection banner', () => {
  it('stays hidden while the API answers', async () => {
    const fetchMock = mockFetch(api);
    renderAt('/');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/health', expect.anything()));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("appears when the server can't be reached, and goes when it is back", async () => {
    let serverUp = false;
    mockFetch((url) => (serverUp ? api(url) : unreachable()));
    // A page that loads no data of its own, so the banner is the only alert.
    renderAt('/orders/new');

    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent(SERVER_DOWN_MESSAGE);
    // The page itself is still there.
    expect(screen.getByRole('heading', { level: 1, name: 'New order' })).toBeInTheDocument();

    serverUp = true;
    await userEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });
});
