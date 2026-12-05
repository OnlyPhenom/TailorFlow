// Helpers for faking the API in tests: fetch is replaced with a mock that
// answers each request with whatever the test hands it.

import { vi } from 'vitest';

export function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// Replaces fetch. `answer` is called with the request path and options and
// returns a Response, or throws to act like the server can't be reached.
export function mockFetch(answer) {
  const fetchMock = vi.fn(async (url, options) => answer(String(url), options));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export const healthy = () => json(200, { ok: true, database: 'tailorflow', today: '2026-12-05' });

export function unreachable() {
  throw new TypeError('Failed to fetch');
}
