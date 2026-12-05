# Screens

Every screen in the web app, what it shows and what it does. A story that adds or changes a screen updates this file (Definition of Done). Report section 7 is written from it.

The app runs at <http://localhost:5173> while `npm run dev` is running in `client/`.

## The frame around every screen

| Part | Desktop (768 px and wider) | Phone (narrower than 768 px) |
| --- | --- | --- |
| Menu | A sidebar on the left with the name TailorFlow and links to Home, Orders, Customers, Workers and Garment types | A bar along the bottom with Home, Orders, Customers and Workers, plus **More**, which opens a small menu with Garment types |
| Current area | Highlighted in the sidebar | Highlighted in the bottom bar; **More** is highlighted while a page under it is open |
| Connection banner | Across the top, above the page | Same, full width |

Each area opens in one click from the menu (one tap on a phone, two for an area under **More**). On a phone the More menu closes as soon as a page is chosen, when Escape is pressed, or when the tailor taps anywhere else.

**Connection banner.** When the app opens it asks the API whether it is up (`GET /api/health`). If the API can't be reached, or the API can't reach the database, a banner appears: "**No connection.** Can't reach the TailorFlow server. Check that it is running, then try again." When the database is the problem, the message is the API's own, for example "Can't reach the database. Check server/.env and that PostgreSQL is running." The banner has a **Try again** button. After that, every request the app makes keeps the banner up to date: it appears when a request can't get through and goes as soon as one does. The page underneath stays visible.

## Shared states

Every screen that loads data uses the same three states (`client/src/components/States.jsx`):

| State | What the tailor sees |
| --- | --- |
| Loading | A small spinner with "Loading…" |
| Empty | A box with a short title (for example "No customers yet"), a line of help and, where it makes sense, a button to add the first one |
| Error | A box with the API's message, in the API's own words (for example "Order 4 can't be cancelled because cutting has already started."), and a **Try again** button that loads the data again |

## Screens

Each screen below gives its purpose, what the tailor can do there, how they get there and leave, and the API calls it makes with their CRUD type. The SQL behind each API call is in [`sql-queries.md`](sql-queries.md).

| Address | Screen | Purpose and actions | Get there / leave | API calls (CRUD) | Built in |
| --- | --- | --- | --- | --- | --- |
| `/` | Home | Placeholder: "Nothing here yet". No actions yet. | Opens first; **Home** in the menu. Leave through the menu. | None | US-0.4 (today's and upcoming deliveries come in Epic 7) |
| `/orders` | Orders | Placeholder | **Orders** in the menu | None | US-0.4 (Epics 6 and 7) |
| `/customers` | Customers | Placeholder | **Customers** in the menu | None | US-0.4 (Epic 2) |
| `/workers` | Workers | Placeholder | **Workers** in the menu | None | US-0.4 (Epic 5) |
| `/garment-types` | Garment types | Placeholder | **Garment types** in the sidebar; **More → Garment types** on a phone | None | US-0.4 (Epic 3) |
| any other address | Page not found | Tells the tailor the address doesn't exist: "There's no page at this address. The link may be old, or the address may have a typo." | An old link or a typo. Leave with **Go to Home** or the menu. | None | US-0.4 |

The connection banner, on every screen, calls `GET /api/health` (Read; query 1 in `sql-queries.md`).

The placeholders are replaced, area by area, by the stories in brackets, and each one updates its row here.
