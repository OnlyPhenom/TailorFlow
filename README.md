# TailorFlow

Tailor Management System for the CS 341 Database Systems course project (Fall 2026).

TailorFlow is a web app for a tailor shop. It keeps customers and their measurements for each garment type. It also records orders, with the fabrics received, the garments to make and the design options chosen for each one, assigns garments to workers, and tracks every order from booking to delivery. The shop's business rules are enforced in PostgreSQL itself, using constraints, triggers and stored procedures, so they hold no matter which screen or script changes the data.

Team: Ibrahim Siddiqui (31552), Ahmad Mustafa Khan (30496)

## Stack

| Layer    | Technology                                            |
| -------- | ----------------------------------------------------- |
| Database | PostgreSQL 16+ (tested on 18), SQL and PL/pgSQL       |
| API      | Node.js 22+, Express, node-postgres (`pg`)            |
| Web app  | React with Vite, React Router                         |

The browser never talks to the database. React calls the Express API, and the API runs parameterized SQL through a `pg` connection pool.

## Folder layout

```
database/
  tailorflow.sql     Creates every table, constraint, view, procedure and trigger, then loads sample data
  rule_checks.sql    Tries to break each business rule; every row should say PASS
server/              Express API (step 3)
client/              React web app (steps 4 to 6)
```

## Set up the database

PostgreSQL's `psql` is in `C:\Program Files\PostgreSQL\18\bin` on Windows; change the version number if yours differs.

1. Create an empty database once, either in pgAdmin (right-click **Databases → Create → Database…**, name it `tailorflow`) or with:

   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -c "CREATE DATABASE tailorflow;"
   ```

2. Build the tables and load the sample data:

   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d tailorflow -f database/tailorflow.sql
   ```

   You can also open `database/tailorflow.sql` in pgAdmin's Query Tool while connected to `tailorflow`, and press F5.

3. Optional: check that every business rule is enforced:

   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d tailorflow -f database/rule_checks.sql
   ```

Running step 2 again resets the database to the sample data. The sample dates are relative to today, so the "upcoming deliveries" list always has entries.

## Build plan

| Step | What                                                         | Status |
| ---- | ------------------------------------------------------------ | ------ |
| 1    | Repository skeleton, README, `.gitignore`                    | Done   |
| 2    | Database script: schema, rules, procedures, sample data      | Done   |
| 3    | Express API with one endpoint group per use case             | Next   |
| 4    | React layout, Customers, Customer profile, Measurements      |        |
| 5    | New order, Orders list, Order detail                         |        |
| 6    | Workers, Garment types, Home                                 |        |
| 7    | Final README, ZIP for submission, screenshots for the report |        |

## Changes from the report draft

The database differs from the ERD and schema in the report in a few places. Update the report to match:

- **`order` is renamed `orders`.** `ORDER` is a reserved word in SQL, so with the old name every query would need `"order"` in quotes.
- **`fabric` has an `order_id` column.** The business rule "a fabric can belong to at most one order" needs this link, but it was missing from the attribute list.
- **Phone numbers are stored as 11 digits without a dash** (for example `03214567890`), so the same number can't be registered twice in two formats. The app shows them as `0321-4567890`.
- **Status values are fixed lists:**
  - Order: `booked → cutting → stitching → ready → delivered`, or `cancelled`
  - Garment: `not_started → cutting → stitching → completed`
  - Payment: `unpaid`, `advance`, `paid`
