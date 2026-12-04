# SQL queries in the application

Every SQL statement the app runs, with its purpose and CRUD type. Each story that adds or changes a query updates this file (Definition of Done). It is the source for report section 7.

All queries use `$1, $2, …` parameters. No value is ever pasted into the SQL text, and `server/test/sql-parameters.test.js` checks this on every run.

## API (`server/src`)

| # | Where | Used by | SQL | Purpose | CRUD | Story |
| - | ----- | ------- | --- | ------- | ---- | ----- |
| 1 | `app.js`, `GET /api/health` | Health check | `SELECT current_database() AS database, CURRENT_DATE AS today` | Confirms the API can reach PostgreSQL, and shows which database it uses and the database server's date | Read | US-0.3 |
| 2 | `db.js`, `withTransaction()` | Any action that saves several rows at once | `BEGIN` … `COMMIT`, or `ROLLBACK` on any error | Saves all the rows of one action together or none of them | (transaction control) | US-0.3 |

## Test setup only (`server/test`, not part of the app)

| # | Where | SQL | Purpose |
| - | ----- | --- | ------- |
| T1 | `reset-test-db.js` | `SELECT 1 FROM pg_database WHERE datname = $1` | Checks whether the test database exists |
| T2 | `reset-test-db.js` | `CREATE DATABASE "tailorflow_test"` (name quoted with `escapeIdentifier`) | Creates the test database the first time |
| T3 | `reset-test-db.js` | the whole of `database/tailorflow.sql` | Rebuilds the test database with the sample data before every test run |
| T4 | `lost-connection.test.js` | `SELECT pg_backend_pid()`, `SELECT pg_terminate_backend($1)` | Cuts an idle connection on purpose, to prove the API survives it |
