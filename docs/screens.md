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
| `/orders/new?customer=<id>` | New order | Placeholder: "Nothing here yet", with **Back to the customer** (or **Go to Customers** without `customer`) | **New order** on the profile | None | US-2.3 (the form comes in US-6.1) |
| `/customers` | Customers | One search box, "Phone number or name". Text made of digits (spaces and dashes allowed) searches phone numbers by any part; anything else searches names by any part, ignoring capitals. **Search** or Enter runs it, and the search is kept in the address (`/customers?q=0321`), so Back returns to the same results. Each result shows the name (a link to the profile), the phone as `0321-4567890` and the number of orders. A main account lists its family members under it; a family member found by name says whose family they belong to. An empty search lists every customer. With no match: "No customer found" and **+ Register new customer**, filled in with what was typed. **+ Register customer** is always at the top. | **Customers** in the menu. Leave through a result, the buttons or the menu. | `GET /api/customers?q=` (Read; queries 8 and 9) | US-0.4, US-2.1, US-2.2 |
| `/customers/new` | Register customer | A form with **Name**, **Phone** (`03214567890` or `0321-4567890`) and **Address**, all required. On **Save**, every missing or wrong field is marked with its own message (for example "Phone is required."). While saving, the button says "Saving…" and can't be pressed again, so one customer is created. A phone that is already registered shows "A customer with this phone number already exists." with a link to that customer, and a link to add the new person as a family member of that customer instead. The registration date is set to today automatically. | **+ Register customer** on Customers, or **+ Register new customer** after a search with no match, which fills in the phone or name that was typed. After saving, the new customer's profile opens. **Cancel** goes back to Customers. | `POST /api/customers` (Create; queries 3 and 4) | US-2.1 |
| `/customers/new?main=<id>` | Add a family member | Only a **Name** field. The page says whose family the person joins, and that they use that customer's phone and address (decision D11). If `<id>` is itself a family member, the page says so and links to adding to that family's main account instead. | **+ Add family member** on a main account's profile, or the link on a duplicate phone. After saving, the new family member's profile opens. **Cancel** goes back to the main account's profile. | `GET /api/customers/:id` (Read; query 7), then `POST /api/customers` (Create; queries 5 and 6) | US-2.1 |
| `/customers/<id>` | Customer profile | Everything about one customer on one page. **Buttons:** **Edit**, **Record measurements** and **New order**. **Details:** the name, phone (shown as `0321-4567890`), address and registration date (for example "5 Dec 2026"). **Family members** (main account only): each family member links to their profile, with their number of orders, plus **+ Add family member**; "No family members yet." when there are none. A family member shows "Family member of …" with a link to the main account, and the main account's phone and address. **Orders**, newest first: order number (marked "alteration" for an alteration), status, delivery date, payment (Unpaid, Advance paid or Paid) with the total (for example "Rs 2,500"), and the booking date; "No orders yet." when there are none. **Latest measurements**, one box per garment type with the date of its newest value. Each value shows its unit, and a value older than the rest of its box shows its own date; "No measurements yet." when there are none. An unknown customer shows "Customer not found" with **Go to Customers**. | Opens after saving a customer, and from search results, family links and the links on a duplicate phone. Leave through the buttons, the links or the menu. | `GET /api/customers/:id` (Read; queries 7, 10, 11 and 12) | US-2.1, US-2.3 |
| `/customers/<id>/edit` | Edit customer | Placeholder: "Nothing here yet", with **Back to the customer** | **Edit** on the profile | None | US-2.3 (the form comes in US-2.4) |
| `/customers/<id>/measurements/new` | Record measurements | Placeholder: "Nothing here yet", with **Back to the customer** | **Record measurements** on the profile | None | US-2.3 (the form comes in US-4.1) |
| `/workers` | Workers | Placeholder | **Workers** in the menu | None | US-0.4 (Epic 5) |
| `/garment-types` | Garment types | Every garment type by name, each with its number of measurements and options (for example "5 measurements · 6 options"). Each name opens the type. **+ Add garment type** at the top. With none yet: "No garment types yet" and **+ Add garment type**. | **Garment types** in the sidebar; **More → Garment types** on a phone. Leave through a type, the button or the menu. | `GET /api/garment-types` (Read; query 16) | US-0.4, US-3.1 |
| `/garment-types/new` | Add a garment type | **Name**, then **Measurements**: one box per measurement, with **+ Add measurement** and **Remove** (at least one is needed). Then **Design options** (optional): **+ Add category** adds a box for the category name with its options, each with **+ Add option** and **Remove**. On **Save**, every problem is marked next to its box and nothing is sent: a missing name, no measurement, a measurement or option listed twice (capitals ignored), a category listed twice, a category without a name or without an option. Blank boxes are left out. A name already used (capitals ignored) is refused with a link to that type. **Save** saves everything together and opens the new type; **Cancel** goes back to the list. | **+ Add garment type** on Garment types | `POST /api/garment-types` (Create; queries 17 to 20) | US-3.1 |
| `/garment-types/<id>` | Garment type | The name, its measurements in the order they were added, and its design options by category (for example "Collar: Band, Shirt"), or "No design options." An unknown type shows "Garment type not found" with **Go to Garment types**. Editing comes in US-3.2. | A name on Garment types; opens after adding a type. Leave through **← All garment types** or the menu. | `GET /api/garment-types/:id` (Read; queries 21 to 23) | US-3.1 |
| any other address | Page not found | Tells the tailor the address doesn't exist: "There's no page at this address. The link may be old, or the address may have a typo." | An old link or a typo. Leave with **Go to Home** or the menu. | None | US-0.4 |

The connection banner, on every screen, calls `GET /api/health` (Read; query 1 in `sql-queries.md`).

The placeholders are replaced, area by area, by the stories in brackets, and each one updates its row here.
