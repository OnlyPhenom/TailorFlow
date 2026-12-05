import { describe, expect, it, vi } from 'vitest';

import { api, ApiError, ApiUnavailableError, onConnectionChange, SERVER_DOWN_MESSAGE } from './api.js';
import { json, mockFetch, unreachable } from './test/fetch.js';

function watchConnection() {
  const states = [];
  const stop = onConnectionChange((state) => states.push(state));
  return { states, stop };
}

describe('api()', () => {
  it('calls /api + path and returns the JSON reply', async () => {
    const fetchMock = mockFetch(() => json(200, [{ customer_id: 1 }]));
    const { states, stop } = watchConnection();

    await expect(api('/customers?q=0300')).resolves.toEqual([{ customer_id: 1 }]);
    expect(fetchMock).toHaveBeenCalledWith('/api/customers?q=0300', expect.objectContaining({ method: 'GET' }));
    expect(states).toEqual([{ up: true }]);
    stop();
  });

  it('sends a body as JSON', async () => {
    const fetchMock = mockFetch(() => json(201, { customer_id: 11 }));

    await api('/customers', { method: 'POST', body: { name: 'Test' } });
    const [, options] = fetchMock.mock.calls[0];
    expect(options.method).toBe('POST');
    expect(options.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(options.body).toBe('{"name":"Test"}');
  });

  it("passes the API's own error message through, with its status", async () => {
    const message = "Order 4 can't be cancelled because cutting has already started.";
    mockFetch(() => json(409, { error: message }));
    const { states, stop } = watchConnection();

    const error = await api('/orders/4/cancel', { method: 'POST' }).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).not.toBeInstanceOf(ApiUnavailableError);
    expect(error.message).toBe(message);
    expect(error.status).toBe(409);
    // A broken rule means the server is up.
    expect(states).toEqual([{ up: true }]);
    stop();
  });

  it("reports the server as unreachable when fetch fails", async () => {
    mockFetch(unreachable);
    const { states, stop } = watchConnection();

    const error = await api('/health').catch((e) => e);
    expect(error).toBeInstanceOf(ApiUnavailableError);
    expect(error.message).toBe(SERVER_DOWN_MESSAGE);
    expect(states).toEqual([{ up: false, message: SERVER_DOWN_MESSAGE }]);
    stop();
  });

  it("uses the API's message when the database is down (503)", async () => {
    const message = "Can't reach the database. Check that PostgreSQL is running.";
    mockFetch(() => json(503, { error: message }));
    const { states, stop } = watchConnection();

    const error = await api('/health').catch((e) => e);
    expect(error).toBeInstanceOf(ApiUnavailableError);
    expect(error.message).toBe(message);
    expect(states).toEqual([{ up: false, message }]);
    stop();
  });

  it('treats a reply that is not from the API (no JSON) as the server being down', async () => {
    // What the development proxy sends when the API isn't running.
    mockFetch(() => new Response('', { status: 500 }));

    const error = await api('/health').catch((e) => e);
    expect(error).toBeInstanceOf(ApiUnavailableError);
    expect(error.message).toBe(SERVER_DOWN_MESSAGE);
  });

  it('lets a cancelled request through without reporting a connection problem', async () => {
    mockFetch(() => {
      throw new DOMException('The operation was aborted.', 'AbortError');
    });
    const listener = vi.fn();
    const stop = onConnectionChange(listener);

    await expect(api('/health')).rejects.toMatchObject({ name: 'AbortError' });
    expect(listener).not.toHaveBeenCalled();
    stop();
  });

  it('a request cancelled while its reply is being read stays cancelled', async () => {
    // fetch() has already answered, but reading the reply is cut short
    // because the screen was left.
    mockFetch(() => {
      const response = json(200, [{ customer_id: 1 }]);
      response.json = () => Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
      return response;
    });
    const listener = vi.fn();
    const stop = onConnectionChange(listener);

    await expect(api('/customers')).rejects.toMatchObject({ name: 'AbortError' });
    expect(listener).not.toHaveBeenCalled();
    stop();
  });
});
