// Loads data from the API for a screen, and keeps track of whether it is
// still loading or failed. Every list and detail screen uses it, so they
// all show the same loading, empty and error states.
//
//   const { data, error, loading, reload } = useApi('/customers');
//
// A null path loads nothing (for screens that only sometimes need data).
// When the path changes (another customer opens), the old data is dropped
// straight away, so one customer's details never show under another's
// address. reload() keeps the data on screen while it loads again.

import { useCallback, useEffect, useState } from 'react';

import { api } from './api.js';

export function useApi(path) {
  // `path` records which path the data belongs to.
  const [state, setState] = useState({ path, data: null, error: null, loading: path !== null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (path === null) {
      setState({ path, data: null, error: null, loading: false });
      return undefined;
    }
    const controller = new AbortController();
    setState((previous) => ({
      path,
      data: previous.path === path ? previous.data : null,
      error: null,
      loading: true,
    }));

    api(path, { signal: controller.signal })
      .then((data) => setState({ path, data, error: null, loading: false }))
      .catch((error) => {
        if (error.name === 'AbortError') return;
        setState({ path, data: null, error, loading: false });
      });

    // Leaving the screen (or loading another path) cancels the request.
    return () => controller.abort();
  }, [path, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  // Until the effect above has run for a new path, the state still holds
  // the old path's result: report it as loading, with no data.
  if (state.path !== path) return { data: null, error: null, loading: path !== null, reload };
  return { data: state.data, error: state.error, loading: state.loading, reload };
}
