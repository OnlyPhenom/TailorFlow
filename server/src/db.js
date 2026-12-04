// Connection to PostgreSQL.
//
// The pool reads PGHOST, PGPORT, PGDATABASE, PGUSER and PGPASSWORD from
// the environment (server/.env). Every query goes through the pool with
// $1, $2 ... placeholders, so values are never pasted into SQL text.

import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config({ quiet: true });

const { Pool, types } = pg;

// DATE columns come back as plain 'YYYY-MM-DD' text instead of JavaScript
// Date objects, so a delivery date never shifts by a day because of time zones.
types.setTypeParser(1082, (value) => value);
// NUMERIC (prices, measurements) and BIGINT (count(*)) come back as numbers.
types.setTypeParser(1700, (value) => (value === null ? null : Number(value)));
types.setTypeParser(20, (value) => (value === null ? null : Number(value)));

export const pool = new Pool({
  max: 10,
  // Give up after 5 seconds if PostgreSQL can't be reached, so a request
  // gets a clear "database is down" reply instead of waiting forever.
  connectionTimeoutMillis: 5000,
});

// If PostgreSQL restarts or drops an idle connection, the pool reports it
// here. Without this listener Node would treat it as unhandled and crash.
// The pool replaces the broken connection on the next query.
pool.on('error', (error) => {
  console.error('An idle database connection was lost:', error.message);
});

export function query(text, params) {
  return pool.query(text, params);
}

// Runs fn(client) inside BEGIN ... COMMIT. If fn throws, everything it
// did is rolled back.
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
