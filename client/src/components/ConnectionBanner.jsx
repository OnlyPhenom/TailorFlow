// A banner across the top of every screen when the API or the database
// can't be reached. It checks once when the app opens, and after that it
// follows every API call: it appears when a call can't reach the server
// and disappears as soon as one succeeds.

import { useCallback, useEffect, useState } from 'react';

import { api, onConnectionChange } from '../api.js';

export function ConnectionBanner() {
  const [connection, setConnection] = useState({ up: true });
  const [checking, setChecking] = useState(false);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      await api('/health');
    } catch {
      // api() has already reported the problem through onConnectionChange.
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    const stop = onConnectionChange(setConnection);
    check();
    return stop;
  }, [check]);

  if (connection.up) return null;

  return (
    <div className="banner" role="alert">
      <p>
        <strong>No connection.</strong> {connection.message}
      </p>
      <button type="button" className="button button-small" onClick={check} disabled={checking}>
        {checking ? 'Checking…' : 'Try again'}
      </button>
    </div>
  );
}
