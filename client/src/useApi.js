// Loads data from the API for a screen, and keeps track of whether it is
// still loading or failed. Every list and detail screen uses it, so they
// all show the same loading, empty and error states.
//
//   const { data, error, loading, reload } = useApi('/customers');

import { useCallback, useEffect, useState } from 'react';

import { api } from './api.js';

export function useApi(path) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ ...previous, error: null, loading: true }));

    api(path, { signal: controller.signal })
      .then((data) => setState({ data, error: null, loading: false }))
      .catch((error) => {
        if (error.name === 'AbortError') return;
        setState({ data: null, error, loading: false });
      });

    // Leaving the screen (or loading another path) cancels the request.
    return () => controller.abort();
  }, [path, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  return { ...state, reload };
}
