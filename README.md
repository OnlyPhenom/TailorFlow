# TailorFlow

Tailor Management System for the CS 341 Database Systems course project (Fall 2026).

TailorFlow is a web app for a tailor shop. It keeps customers and their measurements for each garment type. It also records orders, with the fabrics received, the garments to make and the design options chosen for each one, assigns garments to workers, and tracks every order from booking to delivery. The shop's business rules are enforced in PostgreSQL itself, using constraints, triggers and stored procedures, so they hold no matter which screen or script changes the data.

Team: Ibrahim Siddiqui (31552), Ahmad Mustafa Khan (30496)

## Stack

| Layer    | Technology                                            |
| -------- | ----------------------------------------------------- |
| Database | PostgreSQL 16+ (tested on 18), SQL and PL/pgSQL       |
| API      | Node.js 22+, Express, node-postgres (`pg`)            |
| Web app  | React with Vite, React Router, Lucide icons, Plus Jakarta Sans font |

The icons and the font are installed with npm, so the app looks the same without an internet connection. The colours, font and corner sizes are set in one place: the variables at the top of `client/src/styles.css`.

The browser never talks to the database. React calls the Express API, and the API runs parameterized SQL through a `pg` connection pool.

## Folder layout

```
database/
  tailorflow.sql     Creates every table, constraint, view, procedure and trigger, then loads sample data
  rule_checks.sql    Tries to break each business rule; every row should say PASS
docs/
  product-backlog.md User stories, acceptance criteria, Definition of Done and design decisions
  report.md          Draft of the project report
  schema.dbml        The schema in DBML, for drawing it on dbdiagram.io
  screens.md         Every screen in the web app and what it does
  sql-queries.md     Every SQL query the app runs, with its purpose and CRUD type
scripts/
  check-database.sh  Builds the database and fails if any rule check fails (used by CI)
  make-submission.mjs  Builds TailorFlow.zip, the code ZIP we submit
HOW-TO-RUN.md        The run guide that goes in the submitted ZIP
.github/
  pull_request_template.md  The checklist every pull request fills in
  workflows/ci.yml   Automated checks that run on every pull request
server/
  src/app.js         Builds the Express app: middleware, routes, error handling
  src/index.js       Starts the API on a port
  src/db.js          PostgreSQL connection pool and transaction helper
  src/errors.js      Turns database errors into plain-language replies
  src/validate.js    Input checks (phone, dates, ids, allowed values)
  src/routes/        The API routes for each area (customers.js, garment-types.js and workers.js so far)
  test/              API tests; they run against a separate tailorflow_test database
client/
  src/main.jsx       Starts the React app
  src/App.jsx        Every page and its address
  src/api.js         The one helper every screen uses to call the API
  src/useApi.js      Loads data from the API for a screen
  src/components/    The menu, the connection banner, and the shared loading, empty and error states
  src/pages/         The pages: customers.jsx, garment-types.jsx, workers.jsx, and pages.jsx for areas not built yet
  src/format.js      How phones and dates are shown
  src/styles.css     Colours, layout and the phone version
  vite.config.js     Development server; it passes /api requests on to the API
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

## Run the API

You need Node.js 22 or newer.

1. Install the packages once, in a terminal in the project folder:

   ```powershell
   cd server
   npm install
   ```

2. Copy `server/.env.example` to `server/.env` and set `PGPASSWORD` to your PostgreSQL password. Git ignores `.env`, so the password stays on your computer.

   ```powershell
   Copy-Item .env.example .env
   ```

3. Start the API. It restarts by itself whenever you save a file:

   ```powershell
   npm run dev
   ```

   Open <http://localhost:5000/api/health> in a browser. It should show `"ok": true`, the database name and today's date. If PostgreSQL isn't running, or the password in `.env` is wrong, it answers with a 503 error saying it can't reach the database.

4. Run the API tests, in a second terminal inside `server`:

   ```powershell
   npm test
   ```

   The tests never touch your `tailorflow` database. They use a separate `tailorflow_test` database, which `npm test` creates the first time and rebuilds from `tailorflow.sql` before every run. The login details come from `server/.env`.

Every API reply is JSON. Errors come back as `{ "error": "message" }`:

| Status | Meaning |
| ------ | ------- |
| 400 | Something in the request is missing or has the wrong format |
| 404 | The route or the record doesn't exist |
| 409 | A business rule was broken; the message is the one written in the trigger |
| 503 | The API can't reach the database |

## Run the web app

Start the API first (above), and keep it running.

1. Install the packages once, in a second terminal in the project folder:

   ```powershell
   cd client
   npm install
   ```

2. Start the web app:

   ```powershell
   npm run dev
   ```

   Open <http://localhost:5173>. The web app passes every request that starts with `/api` on to the API at <http://localhost:5000>, so nothing else needs setting up. If the API isn't running, a "No connection" banner appears at the top of the page; start the API and press **Try again**.

3. Run the web app tests, inside `client`:

   ```powershell
   npm test
   ```

   These tests don't need the API or the database: they replace the API with fake replies.

The screens are described in [`docs/screens.md`](docs/screens.md).

## Automated checks (CI)

GitHub Actions runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml) on every pull request and on every push to `develop` and `main`. It starts a fresh PostgreSQL 18 and builds the database from `tailorflow.sql` twice, to prove the script can be run again. It then runs every business-rule check in `rule_checks.sql`, and confirms the checks left the data unchanged. The run fails if any of this goes wrong. It then runs the API tests, the web app tests, and builds the web app to check it compiles. A pull request can only be merged when this check passes.

To run the same database checks on your own computer, open **Git Bash** in the project folder and run the command below. It rebuilds the `tailorflow` database from scratch, so it erases anything you entered there. Replace `your-password` with your PostgreSQL password; it is only used for this command and isn't saved anywhere.

```bash
PSQL="/c/Program Files/PostgreSQL/18/bin/psql.exe" PGHOST=localhost PGUSER=postgres PGPASSWORD=your-password PGDATABASE=tailorflow bash scripts/check-database.sh
```

The last line should say `76 of 76 checks passed`.

## Submission ZIP

The code we submit is one ZIP with only what is needed to run the app: `database/tailorflow.sql`, the `server` and `client` source and package files, `server/.env.example`, and [`HOW-TO-RUN.md`](HOW-TO-RUN.md). Tests, docs, CI files and this README stay out. To build it from the last commit, run this in the project folder:

```powershell
node scripts/make-submission.mjs
```

It writes `TailorFlow.zip`, which Git ignores. `server/test/submission.test.js` checks the file list, and fails if a file the app imports would be left out.

## How we work

The work is planned as user stories (`US-x.y`) on our Trello board, which only team members can open. The full backlog, with every story's acceptance criteria, is in [`docs/product-backlog.md`](docs/product-backlog.md). One card is one story, one branch and one pull request.

### Branches

| Branch | What it is for |
| ------ | -------------- |
| `main` | Stable, demo-ready code. It only receives `develop`, through a pull request, at the end of a phase or before a demo. |
| `develop` | Where finished stories come together. Every story's pull request goes here. |
| `feature/US-x.y-short-name` | New features, one per card |
| `chore/US-x.y-short-name` | Setup work, such as tooling or CI |
| `fix/short-name` | Bug fixes |
| `docs/short-name` | Documentation only |

Nobody pushes directly to `main` or `develop`. GitHub blocks it, and every change arrives through a pull request.

### Commit messages

`type(area): what changed (US-x.y)`, where `type` is one of `feat`, `fix`, `test`, `docs`, `refactor` or `chore`. For example:

```
feat(customers): search by phone or name (US-2.2)
```

### Flow of a card

1. **Product Backlog → Up Next** when we pick the card. We work in one continuous run, phase by phase, with no sprints.
2. **Up Next → In Progress.** Create the card's branch from the latest `develop`, and add the Definition of Done checklist to the card. Each person has at most 2 cards in progress.
3. Commit in small steps, with the tests for the card's acceptance criteria.
4. Open a pull request into `develop`, titled `US-x.y: <story title>`, and fill in the template. Put the PR link on the card, and move the card to **In Review**.
5. When the checks pass and the PR is reviewed, merge it, tick the Definition of Done, and move the card to **Done**.

An acceptance criterion is ticked only when it is built **and** tested.

### Definition of Done

- Meets every acceptance criterion
- Automated tests for the acceptance criteria pass, locally and in CI
- Merged into `develop` through a pull request
- Screens checked at desktop width and phone width (375 px), with no errors in the browser console
- No known critical bugs
- No secrets or personal data committed
- Runs from a fresh clone by following this README
- Every SQL query added or changed is listed in `docs/sql-queries.md`, with its purpose and CRUD type
- Every screen added or changed is described in `docs/screens.md`
- Card in Done with the PR link

## Changes from the report draft

The database differs from the ERD and schema in the report in a few places. Update the report to match:

- **`order` is renamed `orders`.** `ORDER` is a reserved word in SQL, so with the old name every query would need `"order"` in quotes.
- **`fabric` has an `order_id` column.** The business rule "a fabric can belong to at most one order" needs this link, but it was missing from the attribute list.
- **`garment` has no `order_id` column.** A garment belongs to the order of its fabric (Order 1–N Fabric 1–N Garment). Storing `order_id` on the garment as well would make it depend on `fabric_id`, which breaks 3NF.
- **Customers can be main accounts or sub accounts.** A family that shares one phone number has one main account, which holds the phone and address, and each family member is a sub account linked to it through `main_account_id`. Each person has their own measurements and orders. The phone is unique among main accounts; `customer_id` is the primary key.
- **Garment type names are unique regardless of capitals**, so "Kurta" and "kurta" can't both exist.
- **Phone numbers are stored as 11 digits without a dash** (for example `03214567890`), so the same number can't be registered twice in two formats. The app shows them as `0321-4567890`.
- **Status values are fixed lists:**
  - Order: `booked → cutting → stitching → ready → delivered`, or `cancelled`
  - Garment: `not_started → cutting → stitching → completed`
  - Payment: `unpaid`, `advance`, `paid`
