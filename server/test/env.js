// Imported first by every test file. Loads server/.env for the login
// details, then points everything at the separate test database, so tests
// can never change the tailorflow database you use day to day.

import dotenv from 'dotenv';

dotenv.config({ quiet: true });

process.env.PGDATABASE = process.env.PGTESTDATABASE || 'tailorflow_test';

if (!process.env.PGDATABASE.includes('test')) {
  throw new Error(`Refusing to run tests against "${process.env.PGDATABASE}": its name must contain "test".`);
}
