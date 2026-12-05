import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { json, mockFetch } from '../test/fetch.js';
import { useApi } from '../useApi.js';
import { EmptyState, ErrorMessage, Loaded, Loading } from './States.jsx';

describe('shared states', () => {
  it('Loading is announced as a status', () => {
    render(<Loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  });

  it('EmptyState shows its title, text and action', () => {
    render(
      <EmptyState title="No customers yet" action={<button type="button">+ New customer</button>}>
        Register the first customer.
      </EmptyState>,
    );
    expect(screen.getByText('No customers yet')).toBeInTheDocument();
    expect(screen.getByText('Register the first customer.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ New customer' })).toBeInTheDocument();
  });

  it('ErrorMessage shows the message as an alert, and Try again calls back', async () => {
    const onRetry = vi.fn();
    render(<ErrorMessage error={new Error('Order 1 is delivered, so it can no longer be changed.')} onRetry={onRetry} />);

    expect(screen.getByRole('alert')).toHaveTextContent('Order 1 is delivered, so it can no longer be changed.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

// A small screen built the way real screens will be: useApi() + Loaded.
function CustomerList() {
  const result = useApi('/customers');
  return (
    <Loaded result={result} isEmpty={(rows) => rows.length === 0} empty={<EmptyState title="No customers yet" />}>
      {(rows) => (
        <ul>
          {rows.map((row) => (
            <li key={row.id}>{row.name}</li>
          ))}
        </ul>
      )}
    </Loaded>
  );
}

describe('useApi() with Loaded', () => {
  it('shows Loading, then the data', async () => {
    mockFetch(() => json(200, [{ id: 1, name: 'Bilal Ahmed' }]));
    render(<CustomerList />);

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(await screen.findByText('Bilal Ahmed')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows the empty state when there is nothing', async () => {
    mockFetch(() => json(200, []));
    render(<CustomerList />);
    expect(await screen.findByText('No customers yet')).toBeInTheDocument();
  });

  it('shows the error, and Try again loads again', async () => {
    let calls = 0;
    mockFetch(() => {
      calls += 1;
      return calls === 1 ? json(400, { error: 'Search needs at least 2 characters.' }) : json(200, [{ id: 2, name: 'Saad Mirza' }]);
    });
    render(<CustomerList />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Search needs at least 2 characters.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Saad Mirza')).toBeInTheDocument();
    expect(calls).toBe(2);
  });
});
