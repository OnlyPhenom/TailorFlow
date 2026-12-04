// Runs before the tests (npm test). Creates the test database if it's
// missing, then rebuilds it from database/tailorflow.sql, so every test
// run starts from the same sample data.

import './env.js';

import { readFile } from 'node:fs/promises';
import pg from 'pg';

const target = process.env.PGDATABASE;
const script = await readFile(new URL('../../database/tailorflow.sql', import.meta.url), 'utf8');

// CREATE DATABASE has to be run from another database, and its name can't
// be a $1 parameter, so it is quoted safely with escapeIdentifier.
const admin = new pg.Client({ database: 'postgres', connectionTimeoutMillis: 5000 });
await admin.connect();
const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [target]);
if (rowCount === 0) {
  await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(target)}`);
  console.log(`Created the ${target} database.`);
}
await admin.end();

const client = new pg.Client({ connectionTimeoutMillis: 5000 });
await client.connect();
client.on('notice', () => {}); // tailorflow.sql prints notices; they aren't needed here
await client.query(script);
await client.end();

console.log(`Rebuilt ${target} from database/tailorflow.sql.`);
