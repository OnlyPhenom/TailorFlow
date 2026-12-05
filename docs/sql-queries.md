# SQL queries in the application

Every SQL statement the app runs, with its purpose and CRUD type. Each story that adds or changes a query updates this file (Definition of Done). It is the source for report section 7.

All queries use `$1, $2, …` parameters. No value is ever pasted into the SQL text, and `server/test/sql-parameters.test.js` checks this on every run.

## API (`server/src`)

| # | Where | Used by | SQL | Purpose | CRUD | Story |
| - | ----- | ------- | --- | ------- | ---- | ----- |
| 1 | `app.js`, `GET /api/health` | Health check | `SELECT current_database() AS database, CURRENT_DATE AS today` | Confirms the API can reach PostgreSQL, and shows which database it uses and the database server's date | Read | US-0.3 |
| 2 | `db.js`, `withTransaction()` | Any action that saves several rows at once | `BEGIN` … `COMMIT`, or `ROLLBACK` on any error | Saves all the rows of one action together or none of them | (transaction control) | US-0.3 |
| 3 | `routes/customers.js`, `POST /api/customers` | Register customer | `SELECT customer_id, name FROM customer WHERE phone = $1` | Finds the customer who already has this phone, so a duplicate is refused with a link to them. Run again if the insert hits `uq_customer_phone`, when two saves arrive at the same moment | Read | US-2.1 |
| 4 | `routes/customers.js`, `POST /api/customers` | Register customer | `INSERT INTO customer (name, phone, address) VALUES ($1, $2, $3) RETURNING customer_id` | Registers a main account. The registration date is set by the column's default, `CURRENT_DATE` | Create | US-2.1 |
| 5 | `routes/customers.js`, `POST /api/customers` | Add a family member | `SELECT customer_id FROM customer WHERE customer_id = $1` | Checks that the main account exists before adding a family member to it | Read | US-2.1 |
| 6 | `routes/customers.js`, `POST /api/customers` | Add a family member | `INSERT INTO customer (main_account_id, name) VALUES ($1, $2) RETURNING customer_id` | Adds a family member (sub account) with only a name. `trg_customer_rules` refuses a family member of a family member | Create | US-2.1 |
| 7 | `routes/customers.js`, `GET /api/customers/:id` | Customer profile; Add a family member | `SELECT c.customer_id, c.name, c.main_account_id, m.name AS main_account_name, COALESCE(c.phone, m.phone) AS phone, COALESCE(c.address, m.address) AS address, c.date_registered FROM customer c LEFT JOIN customer m ON m.customer_id = c.main_account_id WHERE c.customer_id = $1` | One customer's details. A family member gets the main account's phone and address, and the main account's name | Read | US-2.1 |
| 8 | `routes/customers.js`, `GET /api/customers?q=` | Customers (search) | `SELECT c.customer_id, c.name, c.phone, NULL::int AS main_account_id, NULL AS main_account_name, (SELECT count(*) FROM orders o WHERE o.customer_id = c.customer_id) AS order_count, COALESCE((SELECT json_agg(json_build_object('customer_id', s.customer_id, 'name', s.name, 'order_count', (SELECT count(*) FROM orders o WHERE o.customer_id = s.customer_id)) ORDER BY s.name, s.customer_id) FROM customer s WHERE s.main_account_id = c.customer_id), '[]') AS family FROM customer c WHERE c.main_account_id IS NULL AND c.phone LIKE '%' \|\| $1 \|\| '%' ORDER BY c.name, c.customer_id` | Phone search (any part of the number) and the empty search (`$1` is empty, so every main account matches). Each main account comes with its family members and everyone's number of orders | Read | US-2.2 |
| 9 | `routes/customers.js`, `GET /api/customers?q=` | Customers (search) | `SELECT c.customer_id, c.name, COALESCE(c.phone, m.phone) AS phone, c.main_account_id, m.name AS main_account_name, (SELECT count(*) FROM orders o WHERE o.customer_id = c.customer_id) AS order_count FROM customer c LEFT JOIN customer m ON m.customer_id = c.main_account_id WHERE c.name ILIKE '%' \|\| $1 \|\| '%' ORDER BY c.name, c.customer_id` | Name search (any part, capitals ignored). `%` and `_` in what was typed are escaped, so they match only themselves. A family member gets the main account's phone and name | Read | US-2.2 |

## Test setup only (`server/test`, not part of the app)

| # | Where | SQL | Purpose |
| - | ----- | --- | ------- |
| T1 | `reset-test-db.js` | `SELECT 1 FROM pg_database WHERE datname = $1` | Checks whether the test database exists |
| T2 | `reset-test-db.js` | `CREATE DATABASE "tailorflow_test"` (name quoted with `escapeIdentifier`) | Creates the test database the first time |
| T3 | `reset-test-db.js` | the whole of `database/tailorflow.sql` | Rebuilds the test database with the sample data before every test run |
| T4 | `lost-connection.test.js` | `SELECT pg_backend_pid()`, `SELECT pg_terminate_backend($1)` | Cuts an idle connection on purpose, to prove the API survives it |
