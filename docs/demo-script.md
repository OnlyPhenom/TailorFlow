# Demo video script (US-9.8)

A 2–3 minute screen recording of TailorFlow (brief, submission item 5). The video follows one customer from the counter to delivery, and on the way shows every CRUD operation, both stored procedures, the triggers, the views, and the database refusing a change that breaks a business rule.

Target length: **2:50**. Each scene lists its time, what to do on screen, and what to say. The spoken text is about 350 words, which is a calm pace for 3 minutes. If a take runs long, cut scene 3 (search) first, then step 1 of scene 7 (removing the last garment); everything the brief asks for is still covered.

## Before recording

1. **Reset the sample data**, so the IDs and messages match this script. In a terminal in the project folder:

   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d tailorflow -f database/tailorflow.sql
   ```

   The new customer then becomes customer 11 and the new order becomes Order 12. Reset again before every new take.

2. **Start the API and the web app** as in `HOW-TO-RUN.md`, and open <http://localhost:5173>.
3. **Open pgAdmin's Query Tool** on the `tailorflow` database, in a second window, with this line typed in and not yet run:

   ```sql
   UPDATE orders SET total_price = 1 WHERE order_id = 1;
   ```

4. **Screen:** browser at full screen, zoom 110–125% so the text is readable, bookmarks bar hidden, other tabs closed, notifications off. Record at 1080p.
5. **Sound:** a quiet room, and the microphone close. Do one 10-second test recording and play it back.
6. **Only sample data on screen.** Every name and phone number in the app is invented; don't show the `.env` file or any real account.
7. Keep this page open on a second screen or printed, and rehearse once without recording.

## Script

### 1. Opening (0:00–0:12)

**Screen:** Home page.

**Say:** "This is TailorFlow, an order and workshop system for a gents' tailor shop. It's a React web app with an Express API, and every business rule is enforced inside PostgreSQL. It has one user, the master tailor, who runs the counter and the workshop."

### 2. Home: what needs attention (0:12–0:24)

**Screen:** Point at the four boxes (**Due today**, **Due this week**, **Overdue**, **Ready for pickup**), then at the **Upcoming deliveries** list and the **Overdue** tag on Order 11.

**Say:** "The home page is what the tailor sees each morning: orders due today, this week, overdue, and ready for pickup. The upcoming list comes from a database view, and it flags Order 11 as a day overdue."

### 3. Find a customer (0:24–0:36) · Read

**Screen:** Click **Customers**. Type `Bilal` in the search box and press Enter. Two results appear: **Bilal Ahmad** and **Bilal Ahmed**.

**Say:** "Customers are found by name or phone. Here are two customers called Bilal with nearly the same name, which is exactly why the shop goes by phone number."

### 4. Register a customer, and a refused duplicate (0:36–0:58) · Create

**Screen:** Click **+ Register customer**. Type:

- Name: `Hamza Ali`
- Phone: `0300-0000103`
- Address: `House 12, Gulshan, Karachi`

Click **Save**. The red message appears: "A customer with this phone number already exists. It belongs to Saad Mirza…". Change the phone to `0300-0000111` and click **Save**. Hamza Ali's profile opens.

**Say:** "A new customer walks in. If I enter a phone that's already registered, the database's unique constraint refuses it, and the app says whose number it is, so a family member can be added under that account instead. With his own number, he's registered."

### 5. Record measurements (0:58–1:14) · Create, stored procedure

**Screen:** Click **Record measurements**. Choose **Kurta**. Type Length `40`, Chest `21`, Shoulder `18`, Sleeve `23`, Collar `15.5`. Click **Save**. The profile shows "Kurta measurements saved." and the values under **Latest measurements**.

**Say:** "Each garment type has its own measurements. Saving calls the stored procedure sp_record_measurements, which adds a dated record for each value, so the history is kept."

### 6. Book an order (1:14–1:44) · Create, stored procedure

**Screen:** Click **New order**. Fill in:

- Fabric 1: Type `Lawn`, Colour `White`
- Garment 1: Garment type **Kurta**, Fabric **Fabric 1: Lawn, White**. Point at his measurements, which appear under the garment.
- Daman **Round**, Placket **Hidden**, Collar **Band**; Notes `Slim fit`
- Delivery date: one week from today; Price `4500`; Payment **Advance paid**

Click **Book order**. The profile says "Order 12 booked."

**Say:** "The order records the cloth the customer brought, what to make from it, and the design options, with his measurements shown right here for the cutter. Book order is a single call to sp_create_order, which saves the order, fabric, garment and options together, or nothing at all."

### 7. The workshop: triggers at work (1:44–2:24) · Update

**Screen:** Click **Orders**, type `12` in the search box, press Enter, and click **Order 12**.

1. Click **Remove** on the only garment. The message says "An order needs at least one garment. Cancel order 12 instead." Click **Close**.
2. Click **Assign worker**. Open the list and point out that Nadeem isn't in it. Choose **Imran (Cutter)** and click **Save**.
3. Click **Change status**, choose **Cutting**, and click **Save**. The message says "Garment 1 is now Cutting. Order 12 is now Cutting."
4. Click **Change status**, choose **Completed**, and click **Save**. The order becomes **Ready**. Point at "Order 12 can't be delivered yet: the payment isn't marked as paid."
5. Click **Change payment**, choose **Paid**, and click **Save**. Click **Mark as delivered**, then **Yes, mark delivered**. The order shows **Delivered**.

**Say:** "An order can't lose its last garment; a trigger stops that. Only available workers can be given work, so Nadeem, who is marked unavailable, isn't offered. When the garment moves to cutting, a trigger moves the whole order with it, and once every garment is completed, the order becomes ready by itself. It still can't be delivered until it's paid. Once it's paid, it's delivered."

### 8. Remove a garment (2:24–2:36) · Delete

**Screen:** Click **Orders**, then **Order 5**. Click **Remove** on **Garment 4 (Trouser)**, then **Yes, remove garment**. The message says "Garment 4 (Trouser) removed. Order 5 now has 3 garments."

**Say:** "Order 5 hasn't started, so a garment can still be removed, and the database recounts the order's garments."

### 9. The database has the last word (2:36–2:48)

**Screen:** Switch to pgAdmin and run the prepared line. The error reads "Order 1 is delivered, so it can no longer be changed." (Order 1 is one of the sample orders that was delivered weeks ago.)

**Say:** "These rules aren't only in the screens. Even a direct SQL update is refused by the trigger, so the data stays correct whatever changes it."

### 10. Closing (2:48–2:55)

**Screen:** Back to the browser, on the Home page.

**Say:** "That's TailorFlow: from the counter to delivery, with the rules kept by the database. Thank you."

## What the video covers

| Brief requirement | Where in the video |
| --- | --- |
| The user flow of the application | Scenes 2–8 follow the main journey: Home → find or register a customer → measurements → order → workshop → delivery |
| Create | Customer (4), measurements (5), order (6) |
| Read | Home and its view (2), customer search (3), order page (7) |
| Update | Worker, garment status, payment, delivery (7) |
| Delete | Garment removed from an order (8) |
| Stored procedures | `sp_record_measurements` (5), `sp_create_order` (6) |
| Triggers | `trg_garment_delete_rules` (7.1), `trg_garment_sync_order` (7.3–7.4), `trg_orders_rules` (7.4–7.5 and 9) |
| Constraints | `uq_customer_phone`, the unique phone number (4) |
| Views | `vw_upcoming_orders` (2), `vw_latest_measurements` (5), `vw_garment_details` (7) |
| Connection to PostgreSQL | Every screen reads and writes through the API; scene 9 shows the same database directly |

## If there's time: extra shots

Use these only if the main take finishes under 2:40, or record them as a second short clip. Each takes 8–15 seconds; reset the data first if you record them on their own.

- **New alteration.** Click **Orders**, set the status filter to **All orders**, search for `12`, open Order 12 (now delivered) and click **+ New alteration**: an alteration can only be made of a delivered order of the same customer.
- **Family member.** On the duplicate-phone message in scene 4, click **add them as a family member of Saad Mirza**: family members share the main account's phone.
- **Phone layout.** Narrow the browser to phone width (or use the browser's device view): the menu moves to the bottom and every screen still works.
- **Connection banner.** Stop the API (Ctrl+C in its terminal) and click a menu item: the "No connection" banner appears. Start it again and press **Try again**.
- **Cancel rules.** Open Order 10 (booked) and point at **Cancel order**; open Order 4 (cutting) and show that it isn't offered, because an order can only be cancelled before cutting starts.
- **Garment types.** Open **Garment types → Kurta** to show its measurements and design options, which the tailor can edit.
- **Measurement history.** Open Bilal Ahmed's profile and click **Chest** in the Shalwar Kameez box: both of his chest measurements are listed, newest first.
- **Workers.** Open **Workers** and filter by role or availability; open a worker to see the garments they are working on now.

## After recording

- Check the length is between 2:00 and 3:00, and that every message on screen is readable.
- Check that no real personal data appears: no `.env`, no real names or phone numbers.
- Export as MP4 (H.264, 1080p) and name it `TailorFlow-demo.mp4`.
