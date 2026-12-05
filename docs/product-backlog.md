# TailorFlow: product backlog and board structure

**Status:** approved on 2026-12-04. The Trello board was built from this file.

## 1. Ground rules

- **The course brief is the source of truth.** The brief is *Fall26_CS341 Course Project Details*. Every card below traces back to one of its requirements (section 2). If a card ever conflicts with the brief, the brief wins.
- **The report draft is a reference.** We can change the report when the build shows a better way. The final report must describe the system as it really is.
- **We work by our team working rules** (summarised in the README under "How we work"), with these exceptions for this project:
  - Ahmad reviews and merges his own PRs until Ibrahim joins.
  - Plans are ordered by priority, not by time estimates.

## 2. Brief requirements → cards

Every line of the brief has at least one card.

| Brief requirement | Cards |
| --- | --- |
| 1. Interview a real-world user | US-9.1 |
| 1. Analyse at least 2 existing applications | US-9.2 |
| 1. Describe the business scenario | US-9.2 |
| 2. 6–8 entities with attributes and relationships, cardinality and participation | US-1.1, US-9.3 (decision D1) |
| 2. ER diagram in Chen or Crow's Foot | US-9.3 |
| 3. Relational schema in 3NF (DB Designer or similar) | US-1.1, US-9.4 |
| 3. DDL script with constraints, and the constraints explained in the report | US-1.1, US-9.4 |
| 3. Stored procedures and triggers in the application, explained in the report | US-1.2, US-1.3, US-9.4 |
| 4. Development framework | US-0.3, US-0.4, US-9.5 |
| 4. Connecting the framework to PostgreSQL | US-0.3, US-9.5 |
| 4. Wireframes or sketches | US-9.5 |
| 5. Page-by-page navigation | US-0.4, US-9.6, plus `docs/screens.md` (Definition of Done) |
| 5. Every SQL query in the code, described with snippets | US-9.6, plus `docs/sql-queries.md` (Definition of Done) |
| Overview: CRUD on the data, following the business rules | Epics 2–7 (every story names its CRUD operation) |
| Submission 1: SQL script | US-1.1 to US-1.5, US-9.9 |
| Submission 2: interview video | US-9.1 |
| Submission 3: code as a single ZIP | US-9.9 |
| Submission 4: report in the given format (sections 1–8) | US-9.2 to US-9.7 |
| Submission 5: 2–3 minute demo video | US-9.8 |
| Team: work divided equally, marked individually | Owner on every card (decision D9), US-9.7 |
| Report 5: views and sample data | US-1.4, US-1.5, US-9.4 |
| Report 6: flow diagram of the main user journeys | US-9.5 |

## 3. Board structure

### Lists (left to right)

| List | What goes here |
| --- | --- |
| **Product Backlog** | Every story not picked yet |
| **Up Next** | Stories picked to do next, in the order of section 6 |
| **In Progress** | Work has started and the branch exists. **Max 2 cards per person.** |
| **In Review** | PR is open, CI is running or being reviewed |
| **Done** | PR merged and every Definition of Done item ticked |

A card moves the same day its state changes.

### Labels

| Colour | Label | Meaning |
| --- | --- | --- |
| red | Must | Required by the brief or a business rule |
| orange | Should | Expected, but the project still passes without it |
| yellow | Could | Nice extra; only once all Must cards are done |
| purple | Database | SQL script, triggers, procedures, views, sample data |
| blue | Web app | API and React screens |
| green | Report & submission | Report sections, videos, ZIP |
| sky | Setup | Repo, CI, project skeleton |
| pink | Bug | Something that worked wrongly after it was merged |

### Card template

**Title:** `US-x.y: Short story title`

**Description:**

```
**Story:** As <role>, I want <goal> so that <benefit>.
**Brief requirement:** <section of the brief / report section>
**CRUD:** Create / Read / Update / Delete (whichever apply)
**Branch:** feature/US-x.y-short-name
**PR:** <link, added when the PR opens>
**Reference:** <existing file or design to start from, if any>
```

**Checklists:**
1. *Acceptance criteria.* Copied from section 7. Tick an item only when it is built **and** tested.
2. *Definition of Done.* Copied from section 4.

**Member:** owner (one person).

### Flow of one card

1. Product Backlog → Up Next when we pick the card.
2. Up Next → In Progress: create `feature/US-x.y-name` from the latest `develop`.
3. Commit in small steps: `type(area): what changed (US-x.y)`.
4. Open a PR into `develop`, titled `US-x.y: <story title>`, with the card link. Move the card to In Review.
5. CI passes and the PR is reviewed → merge. Add the PR link to the card, tick the DoD, move it to Done.

## 4. Definition of Done

From the working rules, with two changes and two additions (decisions D7 and D8):

- [ ] Meets every acceptance criterion
- [ ] Automated tests for the acceptance criteria pass, locally and in CI
- [ ] Merged into `develop` through a PR
- [ ] Screens checked at desktop width and phone width (375 px); browser console has no errors
- [ ] No known critical bugs
- [ ] No secrets or personal data committed
- [ ] *(change)* Runs from a fresh clone by following the README. This replaces "Deployed and working", because the brief asks for a ZIP, not a hosted site.
- [ ] *(addition)* Every SQL query added or changed is listed in `docs/sql-queries.md`, with its purpose and CRUD type. This feeds report section 7.
- [ ] *(addition)* Every screen added or changed is described in `docs/screens.md`: its purpose, user actions, how users get to it and leave it, its queries and its CRUD. This feeds report section 7.
- [ ] Card in Done with the PR link

*(change)* "Each role that sees the page" is dropped, because the report has one user type, the tailor.

## 5. Decisions

All fourteen were approved on 2026-12-04. The chosen option is in the middle column.

| # | Decision | Chosen, and why | Alternative not chosen |
| --- | --- | --- | --- |
| D1 | **The brief asks for 6–8 entities; the report lists 10 tables.** The 6–8 is a minimum, not a cap (confirmed on 2026-12-04). | Keep all 10 tables, and model **8 entities** in the ERD. *Measurement* is a relationship with attributes (value, unit, date) between Customer and GarmentMeasurement, and *GarmentCustomization* is the many-to-many link between Garment and CustomizationOption. Both are relationships rather than things in their own right, so this is the correct ER model, and no data is lost. | Draw all 10 tables as entities, or merge or drop tables (this would lose features from the interview). |
| D2 | Report: a garment has **one or many** design options | Change it to **zero or many**. A plain garment with no special options is normal. | Force at least one option per garment. |
| D3 | Report: "can't finish an order until payment status is updated" | It means the payment status must be **paid** before delivery. | Allow delivery with an advance paid. |
| D4 | What happens to old measurements when they're updated | **Keep history.** A new value gets a new row with its date, and screens show the latest one. `date_recorded` in the report only makes sense this way. | Overwrite old values. |
| D5 | What happens to the work already done | Keep the commit on `main`; published history isn't rewritten. Start `develop` from it. Database cards (Epic 1) start **In Review**: we check the existing script against each card's criteria and fix it through PRs. The API code that isn't committed yet is kept only as reference, and each piece lands with its own story and tests. | Delete everything and rewrite from zero. |
| D6 | Test tools | API: Node's built-in `node:test` plus `fetch`, against a separate `tailorflow_test` database (nothing to install). Web app: Vitest plus React Testing Library (installed when US-0.4 starts, after team approval; approved and installed on 2026-12-05). | Jest/Supertest (more to install) |
| D7 | DoD "Deployed and working" | Replace it with "Runs from a fresh clone by following the README". | Host the app online (not required by the brief). |
| D8 | Two extra DoD items (the SQL and screen docs) | Add them. They make report section 7 a copy-and-tidy job, and the brief asks for *all* SQL queries. | Write section 7 at the end from memory. |
| D9 | Owners. The brief says work must be divided equally and contribution is marked individually. | **Ahmad:** Epics 0, 1, 6, 7. **Ibrahim:** Epics 2, 3, 4, 5, 8. **Report:** split by section (US-9.x). Until Ibrahim joins, his cards stay unassigned in the backlog. **Changed on 2026-12-05:** Ahmad builds Epics 2, 3, 4 and 5 as well, so phase 2 can go ahead before the deadline; those cards are owned by Ahmad. | Assign as you go. |
| D10 | Which clothes the app is for | **Gents tailoring only.** The sample garment types and customers are gents, and one design option per category fits gents wear. Ladies garments are under "Won't do". | Gents and ladies. |
| D11 | A family that shares one phone number | **Main account + sub accounts.** A customer is either a *main account*, which holds the phone (unique) and the address, or a *sub account*: a family member linked to one main account, using its phone and address. One level only: a sub account has no sub accounts of its own. Each person has their own measurements and **their own orders (one order per person)**. Customer refers to itself (`main_account_id`), so there is no new entity. `customer_id` stays the primary key; the phone is only how the tailor finds the family. Worker phones stay unique. | Customer unique by phone and name (no family grouping, address typed for each person); one order for the whole family (every order rule would also have to check family membership); one phone per person (families can't be recorded). |
| D12 | `garment` stored both `order_id` and `fabric_id`, but the fabric already fixes the order (`fabric_id → order_id`), so the table wasn't in 3NF | **Drop `garment.order_id`.** A garment reaches its order through its fabric: Order 1–N Fabric 1–N Garment. | Keep the column as deliberate redundancy and defend it in the report. |
| D13 | US-1.3 asked for the API to call the procedures with `CALL`, but those routes are built later | **Move that criterion to US-4.1 and US-6.1**, the stories that build those routes. US-1.3 can close in the Foundation phase. | Keep US-1.3 open until the Orders phase. |
| D14 | How the work is scheduled | **One continuous run to the deadline, with no sprints.** The work is ordered in four phases (section 6), and each card is picked when the one before it is done. There are no sprint planning, review or retrospective meetings. | Four time-boxed sprints. |

## 6. Order of work

One continuous run to the deadline (decision D14). Phases set the order in which cards are picked; they are not time boxes.

| Phase | Goal | Cards |
| --- | --- | --- |
| 1. Foundation | Workflow, CI and a database that meets the brief | US-0.1 to 0.3, US-1.1 to 1.7, US-9.3, US-9.4 (draft) |
| 2. People and setup | Shell, customers, measurements, garment types, workers | US-0.4, Epics 2, 3, 4, 5 |
| 3. Orders | Orders, garment work and the home screen | Epics 6, 7, 8 |
| 4. Wrap-up | Report, videos, ZIP, bug fixes | US-9.1, 9.2, 9.5 to 9.9 |

## 7. Backlog

43 stories in 10 epics. Every story is **Must** unless marked otherwise.

### Epic 0: Project setup (Setup)

**US-0.1: Repository workflow**
As a team member, I want a `develop` branch, a PR template and branch rules so that every change is reviewed and traced to a card.
*Brief: submission 3 (code).*
- [ ] `develop` exists, created from `main`
- [ ] Neither `main` nor `develop` accepts direct pushes, force-pushes or deletion; changes arrive only through a PR. No approval is required while Ahmad reviews alone. The "CI must pass" rule is added in US-0.2, because GitHub can only require a check that already exists.
- [ ] The PR template asks for: story ID, what was built, how to test it, screenshots, card link, and a desktop/phone check
- [ ] The README has a "How we work" section: branches, commit format and the card flow

**US-0.2: Automated checks (CI)**
As a team member, I want tests to run on every PR so that broken code can't be merged.
*Brief: submission 1 and 3 (the script and code must run).*
- [ ] A GitHub Actions workflow runs on every PR and on every push to `develop` and `main`
- [ ] It starts PostgreSQL, runs `tailorflow.sql`, then `rule_checks.sql`, and fails if any check fails
- [ ] It runs the API tests, and the web app tests once they exist
- [ ] The result shows on the PR
- [ ] The CI check is required in the branch protection of `main` and `develop`, so a PR can merge only when CI passes (moved here from US-0.1)

**US-0.3: API connected to PostgreSQL**
As the team, we want an Express API that connects to PostgreSQL through a connection pool so that the browser never talks to the database directly.
*Brief: 4 (framework and connectivity). Reference: `server/src/index.js`, `db.js`, `errors.js`, `validate.js`.*
- [ ] `GET /api/health` returns the database name and today's date
- [ ] Database settings come from `server/.env`; `.env.example` has no real values
- [ ] If the database is down, the API answers with a clear 503 message instead of crashing
- [ ] Errors raised by triggers come back as readable messages (400 or 409), not as raw database errors
- [ ] All SQL uses parameters (`$1`, `$2`); no SQL is built by joining strings
- [ ] Tests run against a separate `tailorflow_test` database that is reset before each run

**US-0.4: Web app shell and navigation**
As the tailor, I want a menu with Home, Customers, Orders, Workers and Garment types so that I can reach each area in one click.
*Brief: 4 (framework), 5 (page-by-page navigation). Reference: wireframes artifact.*
- [ ] A React + Vite app in `client/` calls the API through one helper
- [ ] Sidebar on desktop, bottom bar on phone width (375 px)
- [ ] An unknown address shows "Page not found" with a link to Home
- [ ] If the API is down, a friendly banner explains it
- [ ] Shared loading, empty and error states

### Epic 1: Database (Database)

**US-1.1: Tables, keys and constraints**
As the tailor, I want customers, workers, garment types, measurements, orders, fabrics and garments stored with the right links so that every record belongs where it should.
*Brief: 2, 3, submission 1. Reference: `database/tailorflow.sql` on `main`.*
- [ ] One script, `database/tailorflow.sql`, creates everything and can be run again (it drops old objects first)
- [ ] Tables match the final ERD (decision D1)
- [ ] Every primary key, foreign key, UNIQUE and CHECK constraint has a name, so the report can list it
- [ ] Every table is in 3NF (checked table by table in US-9.4)
- [ ] A garment reaches its order through its fabric; `garment` has no `order_id` (decision D12)
- [ ] A worker's phone is unique. A customer is a main account with a unique phone and an address, or a sub account linked to one main account, with no phone or address of its own; sub accounts go one level only (decision D11)
- [ ] Delivery date ≥ order date; price ≥ 0; measurement value > 0; statuses come from fixed lists
- [ ] Garment type names are unique regardless of capital letters (today "Abaya" and "abaya" can both exist)

**US-1.2: Business rules enforced by triggers**
As the tailor, I want the database itself to refuse anything that breaks a shop rule so that no screen or mistake can corrupt an order.
*Brief: 3 (triggers). Report §3.*
- [ ] The order status follows its garments, and the order becomes *ready* only when every garment is completed
- [ ] An order can be cancelled only before cutting starts
- [ ] An order can be delivered only when it is ready and paid, with all garments delivered together
- [ ] A garment can be removed only if work on it hasn't started, and it can't be the order's last garment
- [ ] A garment has at most one worker, only available workers can be assigned, and a garment needs a worker before work starts
- [ ] A fabric belongs to one order, and a garment can only use a fabric from its own order
- [ ] An alteration must point to a delivered order of the same customer
- [ ] Delivered and cancelled orders can't be changed
- [ ] `number_of_garments` always matches the real count
- [ ] A chosen design option must belong to the garment's type, with at most one option per category

**US-1.3: Stored procedures**
As the tailor, I want an order saved together with its fabrics, garments and options in one step so that a half-entered order is never stored.
*Brief: 3 (stored procedures). Report rule: "an order is not added until all necessary details are entered".*
- [ ] `sp_create_order` saves the order, fabrics, garments and options in one transaction; any error saves nothing
- [ ] `sp_record_measurements` saves a set of measurements in one call, skipping blank values

The API calling both with `CALL` is checked in US-4.1 and US-6.1 (decision D13).

**US-1.4: Views**
As the tailor, I want ready-made lists for upcoming deliveries, latest measurements and garment details so that screens can load them with simple queries.
*Report §5 (views).*
- [ ] `vw_upcoming_orders`: open orders due within 7 days, including overdue ones, with days left
- [ ] `vw_latest_measurements`: the newest value of each measurement for each customer
- [ ] `vw_garment_details`: each garment with its type, fabric, worker and chosen options

**US-1.5: Sample data**
As the team, we want realistic sample data at every stage so that we can test and demo every screen.
*Report §5 (sample data used to test).*
- [ ] At least 8 customers, including one main account with two sub accounts (family members), 5 workers (one unavailable), and 5 gents garment types with fields and options (decisions D10, D11)
- [ ] At least one order at every status, plus one alteration and one cancelled order
- [ ] Dates are relative to today, so "upcoming" and "overdue" always have entries
- [ ] Only invented names and phone numbers; no real people

**US-1.6: Rule tests**
As the team, we want a script that tries to break every rule so that we can prove the triggers and constraints work.
*Brief: 3. Proof for report §5.*
- [ ] `rule_checks.sql` runs inside a transaction that is rolled back, so the data is unchanged
- [ ] At least one check for every criterion in US-1.1 to US-1.3
- [ ] Every check passes, and the script runs in CI

**US-1.7: Every fabric is used by at least one garment**
As the tailor, I want the database to refuse a fabric that no garment is made from so that an order never lists cloth that isn't being used.
*Brief: 3 (triggers). Report §4 (R5). Found while writing report section 4 (US-9.3): `sp_create_order` checked this only when an order was created.*
- [ ] A fabric's last garment can't be removed, or moved to another fabric, unless the fabric is removed too
- [ ] A fabric can't be added to an order without a garment made from it
- [ ] The rule is checked when the change is saved, so a fabric and its garment can be added (or removed) together, and `sp_create_order` still works
- [ ] Rule checks prove each case, and the note on R5 in report section 4.2 is updated

### Epic 2: Customers (Web app)

**US-2.1: Register a customer** (Create)
As the tailor, I want to register a customer with name, phone and address so that I can take their measurements and orders.
- [ ] Name, phone and address are required, and the form says which one is missing
- [ ] The phone is accepted as `03214567890` or `0321-4567890`, stored as 11 digits and shown as `0321-4567890`
- [ ] A duplicate phone is refused with "A customer with this phone number already exists", plus a link to that customer, where a family member can be added instead
- [ ] A family member is added as a sub account of an existing customer: only the name is required, and they use the main account's phone and address (decision D11)
- [ ] The registration date is set automatically
- [ ] Clicking Save twice creates only one customer
- [ ] After saving, the new customer's profile opens

**US-2.2: Search customers** (Read)
As the tailor, I want to find a customer by phone number or name so that I can pull up their record even when I'm unsure of the spelling.
*Report research: competitors search by name only.*
- [ ] One search box: digits search phone numbers (partial match), and letters search names (partial match, capitals ignored)
- [ ] Each result shows the name, phone and number of orders
- [ ] A phone search shows the main account with its sub accounts under it (decision D11)
- [ ] With no match, it shows "No customer found" and a "Register new customer" button, filled in with what was typed
- [ ] An empty search lists every customer

**US-2.3: Customer profile** (Read)
As the tailor, I want a customer's details, latest measurements and orders on one page so that everything about them is in one place.
- [ ] Shows the name, phone, address and registration date
- [ ] A main account lists its sub accounts, and a sub account links back to its main account (decision D11)
- [ ] Orders newest first, each with status, delivery date and payment
- [ ] Latest measurements grouped by garment type, each with its date
- [ ] Buttons: Edit, Record measurements, New order
- [ ] An unknown customer shows a "not found" page

**US-2.4: Edit a customer** (Update)
As the tailor, I want to edit a customer's name, phone or address so that their record stays correct.
- [ ] Same checks as registration; a duplicate phone is refused
- [ ] Cancel leaves everything unchanged
- [ ] The customer's orders and measurements stay linked

### Epic 3: Garment types (Web app)

**US-3.1: Add a garment type** (Create)
As the tailor, I want to add a garment type with the measurements it needs and its design options so that I can take orders for any kind of clothing.
*Report research: E-Tailors can't add new garment types.*
- [ ] The name is required and unique, regardless of capital letters
- [ ] It has at least one measurement field, and field names are unique within the type
- [ ] Options are grouped by category (for example Collar: Band, Shirt), and each option is unique within its category
- [ ] Everything is saved together; if any part is invalid, nothing is saved

**US-3.2: Edit a garment type** (Update, Delete)
As the tailor, I want to rename a type and add, rename or remove its fields and options so that the list matches how I work.
- [ ] The type, its fields and its options can be renamed
- [ ] A field can be removed only if no measurement uses it, and an option only if no garment uses it; otherwise a clear message explains why
- [ ] The last measurement field can't be removed
- [ ] Existing orders and measurements show the new names

### Epic 4: Measurements (Web app)

**US-4.1: Record measurements** (Create)
As the tailor, I want to record a customer's measurements for one garment type, in any order, filling only the fields that type needs, so that I don't waste time.
*Report §1 (interview), research (fixed entry order, one unit for everything).*
- [ ] After choosing a garment type, only its fields are shown, all on one form, fillable in any order
- [ ] Each value has its own unit (inches or cm); the default is inches
- [ ] Blank fields are skipped, and values must be greater than 0
- [ ] Values are saved with today's date, and the profile shows them straight away
- [ ] Saved in one call to `sp_record_measurements`, using `CALL` (moved from US-1.3, decision D13)

**US-4.2: Update measurements** (Create, Read)
As the tailor, I want to update measurements when they change, keeping the older values, so that new orders use the latest numbers.
*Decision D4.*
- [ ] The form opens filled with the latest values and their dates
- [ ] Changed values are saved as new records with today's date, and old records are kept
- [ ] The profile shows the latest value and the date it was recorded
- [ ] *(Should)* The history of one measurement can be viewed

### Epic 5: Workers (Web app)

**US-5.1: Add a worker** (Create)
As the tailor, I want to add a worker with name, phone and role so that I can assign garments to them.
*Report rule: "a worker is not added until all necessary details are entered".*
- [ ] Name, phone and role are required
- [ ] The role is one of: cutter, stitcher, embroiderer, finisher
- [ ] The phone is unique and follows the same format rules as customer phones
- [ ] A new worker is available by default

**US-5.2: Search workers** (Read)
As the tailor, I want to search workers by name or phone and filter by role and availability so that I can find the right person.
*Report research: Smart Tailors' filters.*
- [ ] One search box for name or phone
- [ ] Filters for role and availability
- [ ] Each result shows how many garments the worker is working on now

**US-5.3: Worker details and edit** (Read, Update)
As the tailor, I want to see a worker's current garments, edit their details and mark them unavailable so that new work doesn't go to someone who is away.
- [ ] Shows the worker's current garments, each linking to its order
- [ ] Name, phone, role and availability can be edited, with the same checks as when adding
- [ ] An unavailable worker isn't offered when assigning garments
- [ ] Their existing garments stay assigned to them

### Epic 6: Orders (Web app)

**US-6.1: Create an order** (Create)
As the tailor, I want to create an order with the customer's fabrics and the garments to make, with a fabric and design options for each garment, so that every detail is recorded at booking.
*Brief: stored procedure. Report rules: a fabric is tagged to one order; an order isn't added until complete.*
- [ ] Starts from the customer profile (customer filled in) or from Orders → New order (find the customer by phone or name)
- [ ] The order is for one person, a main account or a sub account; family members each get their own order (decision D11)
- [ ] At least one fabric (type and colour) and at least one garment, and every fabric is used by at least one garment
- [ ] Each garment has a type, a fabric from this order, any options (at most one per category), and optional notes
- [ ] Shows the customer's latest measurements for the chosen types, with a warning if none are recorded
- [ ] The order date defaults to today; the delivery date is required and can't be before the order date
- [ ] The tailor types the price (≥ 0) and picks the payment status: unpaid, advance or paid
- [ ] Saved in one step through `sp_create_order`, using `CALL` (moved from US-1.3, decision D13): on any error, nothing is saved and the message is shown. Clicking twice creates one order.
- [ ] The new order opens with status *booked*

**US-6.2: Create an alteration order** (Create)
As the tailor, I want to record an alteration as a new order linked to the original so that alteration work is tracked on its own.
*Report rule: alterations must be created as a new order.*
- [ ] A delivered order has a "New alteration" button, which fills in the customer and the original order
- [ ] Only a delivered order of the same customer can be the original
- [ ] The original order lists its alterations, with links
- [ ] The alteration has its own dates, price and payment

**US-6.3: View and search orders** (Read)
As the tailor, I want to filter orders by status, payment and due date, and search by order number, phone or customer name, so that I can find any order.
- [ ] By default it shows open orders, sorted by delivery date
- [ ] Filters: status (all, open, or one status), payment, and due (today, this week, overdue)
- [ ] Overdue orders are highlighted
- [ ] With no match, it shows an empty-state message

**US-6.4: Order detail** (Read)
As the tailor, I want one page with everything about an order so that I can manage it from there.
- [ ] Shows the customer, dates, price, payment, status and fabrics
- [ ] Each garment shows its type, fabric, options, worker, status and notes
- [ ] Links to the original order or to its alterations
- [ ] Only allowed actions appear (for example, Cancel is hidden once cutting has started)

**US-6.5: Upcoming deliveries** (Read)
As the tailor, I want to see orders due in the next 7 days, and overdue ones, so that work is finished on time.
- [ ] Uses `vw_upcoming_orders`
- [ ] Sorted by delivery date, showing the days left or "overdue"
- [ ] Delivered and cancelled orders are left out

**US-6.6: Update payment status** (Update)
As the tailor, I want to set the payment status to unpaid, advance or paid so that I know what's owed.
- [ ] Can be changed on open orders
- [ ] Can't be changed on delivered or cancelled orders
- [ ] The new status shows straight away

**US-6.7: Cancel an order** (Update)
As the tailor, I want to cancel an order before cutting starts so that orders the customer withdraws are closed.
- [ ] Available only while the order is *booked*
- [ ] Asks for confirmation first
- [ ] After cutting starts, it's refused with a clear message
- [ ] A cancelled order can't be changed

**US-6.8: Deliver an order** (Update)
As the tailor, I want to mark an order delivered when the customer collects it so that the order is closed.
- [ ] Allowed only when the order is *ready* (every garment completed) and paid; otherwise the message says what's missing
- [ ] Asks for confirmation first
- [ ] All garments are delivered together, and the order is locked afterwards

**US-6.9: Edit delivery date and price** (Update), **Should**
As the tailor, I want to change the delivery date or price of an open order so that it reflects what I agreed with the customer.
*Interview: the price is at the tailor's discretion.*
- [ ] The delivery date can't be before the order date
- [ ] The price is ≥ 0
- [ ] Not allowed on delivered or cancelled orders

### Epic 7: Garment work (Web app)

**US-7.1: Assign a garment to a worker** (Update)
As the tailor, I want to assign each garment to one worker, and reassign it if needed, so that everyone knows what to make.
- [ ] The list offers only available workers, showing each one's role
- [ ] A garment has one worker; reassigning replaces the old one
- [ ] Not allowed on delivered or cancelled orders

**US-7.2: Change a garment's status** (Update)
As the tailor, I want to move each garment from not started → cutting → stitching → completed so that the order's status updates itself.
*Report use case "Change an item or order's status". The order status comes from its garments; cancel and deliver are US-6.7 and US-6.8.*
- [ ] A worker must be assigned before work starts
- [ ] The order status follows automatically (booked, cutting, stitching, ready)
- [ ] The order becomes *ready* only when every garment is completed
- [ ] Not allowed on delivered or cancelled orders

**US-7.3: Remove a garment from an order** (Delete)
As the tailor, I want to remove a garment that hasn't been started so that I can fix booking mistakes.
- [ ] Allowed only for a garment that is *not started*
- [ ] The order's last garment can't be removed; the message suggests cancelling the order instead
- [ ] Asks for confirmation first, and the garment count updates

### Epic 8: Home (Web app)

**US-8.1: Home screen** (Read)
As the tailor, I want a simple start page showing today's work so that I can see what needs attention without extra analytics.
*Report research: competitors' home pages are cluttered with analytics.*
- [ ] Counts for due today, due this week, overdue, and ready for pickup; each opens the order list with that filter
- [ ] A short list of upcoming deliveries
- [ ] Quick actions: Find customer, New customer, New order

### Epic 9: Report and submission (Report & submission)

**US-9.1: Interview proof**
As the instructor, I want a recording of the interview with a real tailor so that I can confirm the scenario comes from real practice.
*Brief: 1, submission 2.*
- [ ] Video file of the interview is ready to submit
- [ ] Report section 2 summarises the findings and how they shaped the system

**US-9.2: Report sections 1–3 (title, scenario and research, business rules and use cases)**
As the instructor, I want the scenario, the research and the rules described so that I can judge the problem and the system's purpose.
*Brief: report format 1–3.*
- [ ] Title page has the course, project title, names and ERPs
- [ ] At least two existing apps are compared: features, strengths and limitations
- [ ] Business rules and use cases match what was built (decisions D2 and D3 applied)

**US-9.3: Report section 4 (data modeling)**
As the instructor, I want the entities, attributes, relationships and an ER diagram so that I can check the data model.
*Brief: 2, report format 4.*
- [ ] 6–8 entities described with attributes (decision D1)
- [ ] Every relationship has cardinality and participation
- [ ] Crow's Foot ER diagram that matches `tailorflow.sql`

**US-9.4: Report section 5 (database design and implementation)**
As the instructor, I want the schema, normalization, DDL, procedures, triggers, views and sample data explained so that I can check the database design.
*Brief: 3, report format 5.*
- [ ] Relational schema diagram (dbdiagram.io) that matches the script
- [ ] 3NF justified table by table
- [ ] DDL snippets, explaining primary keys, foreign keys and every named constraint
- [ ] Each stored procedure, trigger and view explained with its purpose
- [ ] The sample data is shown

**US-9.5: Report section 6 (application design and flow)**
As the instructor, I want to know the framework, how it connects to PostgreSQL, the wireframes and the user flow so that I can follow the application's design.
*Brief: 4, report format 6.*
- [ ] Framework and connection explained: React → Express → `pg` pool → PostgreSQL
- [ ] Wireframes included
- [ ] Flow diagram of the main user journeys

**US-9.6: Report section 7 (screen by screen, with SQL)**
As the instructor, I want each screen's purpose, actions, navigation, SQL and CRUD so that I can check every query.
*Brief: 5, report format 7. Built from `docs/screens.md` and `docs/sql-queries.md`.*
- [ ] Every screen in the app is covered
- [ ] Every SQL query in the code appears, with its purpose and a snippet or screenshot
- [ ] CRUD operations are named for each screen

**US-9.7: Report section 8 (team contributions)**
As the instructor, I want each member's responsibilities and completed work so that I can mark individual contribution.
*Brief: team rules, report format 8.*
- [ ] Built from card owners and Git history
- [ ] Both members confirm it

**US-9.8: Demo video**
As the instructor, I want a 2–3 minute video of the main user flow so that I can see the application working.
*Brief: submission 5.*
- [ ] 2–3 minutes long, showing the main journeys from the flow diagram
- [ ] Uses sample data only; no real personal data on screen

**US-9.9: Submission package**
As the instructor, I want the SQL script and the code as one ZIP so that I can run the application myself.
*Brief: submission 1 and 3.*
- [ ] `tailorflow.sql` runs on an empty database without errors
- [ ] The ZIP has every code file but no `node_modules`, `.env` or other secrets
- [ ] The app runs from the unzipped folder on a clean machine by following the README
- [ ] Final check against the brief's 5 submission items

## 8. Won't do in this project

These are recorded so they aren't added by accident. Any of them can come back as a new card if the team decides so.

- **Login and user accounts.** The report has one user type, and the brief doesn't ask for them.
- **Automatic pricing.** The interview showed the price is at the tailor's discretion.
- **Hosting online.** The brief asks for a ZIP that runs locally.
- **Analytics dashboards.** The research found them clutter.
- **Ladies garments.** TailorFlow is for gents tailoring (decision D10).
- **A mobile app or customer-facing app.** The web app was chosen on 2026-11-28.
- **SMS or notifications, and fabric stock.** Out of scope for the brief.
