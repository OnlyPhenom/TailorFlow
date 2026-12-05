// The loading, empty and error states every screen shares, so they look
// and read the same everywhere.

export function Loading({ label = 'Loading…' }) {
  return (
    <p className="state state-loading" role="status">
      <span className="spinner" aria-hidden="true" />
      {label}
    </p>
  );
}

// Shown when a list has nothing in it. `action` is an optional button or
// link, such as "+ New customer".
export function EmptyState({ title, children, action }) {
  return (
    <div className="state state-empty">
      <p className="state-title">{title}</p>
      {children && <p className="state-text">{children}</p>}
      {action}
    </div>
  );
}

// Shown when loading or saving failed. The message is the API's own, so a
// broken business rule shows the rule in plain words.
export function ErrorMessage({ error, onRetry }) {
  const message = typeof error === 'string' ? error : error?.message;
  return (
    <div className="state state-error" role="alert">
      <p className="state-text">{message || 'Something went wrong.'}</p>
      {onRetry && (
        <button type="button" className="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

// Picks the right state for a useApi() result. Renders children(data) once
// the data is there, or the empty state when `isEmpty(data)` is true.
export function Loaded({ result, isEmpty, empty, children }) {
  const { data, error, loading, reload } = result;
  if (loading && data === null) return <Loading />;
  if (error) return <ErrorMessage error={error} onRetry={reload} />;
  if (isEmpty?.(data)) return empty;
  return children(data);
}
