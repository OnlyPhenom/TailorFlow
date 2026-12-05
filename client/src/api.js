// The one place the web app talks to the API. Every screen calls api()
// instead of fetch(), so errors are handled the same way everywhere:
//
//   * a reply with { error: "..." } becomes an ApiError with that message
//     (for a broken business rule, it's the message written in the trigger)
//   * if the API or the database can't be reached, it becomes an
//     ApiUnavailableError, and the "can't reach the server" banner appears
//
// Paths are relative to /api, for example api('/customers?q=0321').

// `data` is the whole reply, for replies that carry more than the message,
// such as the customer who already has a phone number.
export class ApiError extends Error {
  constructor(message, status, data = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

// The API itself is down, or it answered 503 because it can't reach
// PostgreSQL. Either way, nothing on screen can be loaded or saved.
export class ApiUnavailableError extends ApiError {
  constructor(message, status = 0) {
    super(message, status);
    this.name = 'ApiUnavailableError';
  }
}

export const SERVER_DOWN_MESSAGE =
  "Can't reach the TailorFlow server. Check that it is running, then try again.";

// Screens that show the connection state (the banner) subscribe here.
const listeners = new Set();

export function onConnectionChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function reportConnection(state) {
  for (const listener of listeners) listener(state);
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  const options = { method, signal };
  if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch (error) {
    // A cancelled request (the screen was left) is not a connection problem.
    if (error.name === 'AbortError') throw error;
    reportConnection({ up: false, message: SERVER_DOWN_MESSAGE });
    throw new ApiUnavailableError(SERVER_DOWN_MESSAGE);
  }

  // Every API reply is JSON. Anything else (an empty reply, or an HTML
  // error page) came from something in between, such as the development
  // proxy when the API isn't running.
  // A request cancelled while its reply is being read is still cancelled.
  const data = await response.json().catch((error) => {
    if (error.name === 'AbortError') throw error;
    return null;
  });

  if (response.status === 503 || (!response.ok && !data?.error)) {
    const message = data?.error ?? SERVER_DOWN_MESSAGE;
    reportConnection({ up: false, message });
    throw new ApiUnavailableError(message, response.status);
  }

  reportConnection({ up: true });

  if (!response.ok) {
    throw new ApiError(data.error, response.status, data);
  }
  return data;
}
