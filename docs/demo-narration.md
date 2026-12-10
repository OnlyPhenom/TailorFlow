# Demo narration (US-9.8)

Every spoken line of the demo video, for recording the voice-over on its own. The screen recording is made separately, scene by scene, and each line is laid over the part of the video it describes. What happens on screen during each line is in [`demo-script.md`](demo-script.md).

## How to record

- **One file per line**, named by its ID: `L01.m4a`, `L02.m4a` … `L16.m4a`, then `E01.m4a` … `E08.m4a`. The Windows **Sound Recorder** app saves `.m4a`, which is fine; any common audio format works.
- Leave about half a second of silence at the start and end of each file. If you fumble a line, record that file again; nothing else changes.
- Speak at a calm, even pace, a little slower than normal conversation. The times below assume about 2.4 words a second.
- Same room, same microphone distance and same volume for every file, so the lines sound like one recording.
- Put all the files in one folder and tell us where it is.

**Main video (L01–L16):** about 2:30 of speech. With the on-screen actions in between, the video comes to about 2:55, inside the brief's 2–3 minutes.

**Extras (E01–E08):** about 1:20 of speech in all. Adding them all would take the video past 3 minutes, so they become a second, optional clip ("extended demo"). If the main video comes out short, one or two of them can go into it, just before L16.

## The scene 9 clip (pgAdmin)

The screen recorder only films the web app, so scene 9 is a short clip of its own:

1. Reset the sample data and run the main recording first, so Order 12 exists and is delivered. Or, on a fresh copy of the data, book and deliver an Order 12 by hand as in scenes 4 to 7.
2. Open pgAdmin's Query Tool on `tailorflow`, with `UPDATE orders SET total_price = 1 WHERE order_id = 12;` typed in.
3. Start a screen recording of the pgAdmin window (Snipping Tool: **Win+Shift+R**, then drag over the window).
4. Wait a second, run the line (F5), and let the error "Order 12 is delivered, so it can no longer be changed." stay on screen for about 8 seconds. Stop the recording.

About 12 seconds is enough. Its own sound isn't used: L15 is laid over it.

## Main video

| ID | Scene | Line | About |
| --- | --- | --- | --- |
| L01 | 1. Opening | This is TailorFlow, an order and workshop system for a gents' tailor shop. It's a React web app with an Express API, and every business rule is enforced inside PostgreSQL. It has one user, the master tailor, who runs the counter and the workshop. | 18 s |
| L02 | 2. Home | The home page is what the tailor sees each morning: orders due today, this week, overdue, and ready for pickup. The upcoming list comes from a database view, and it flags Order 11 as a day overdue. | 15 s |
| L03 | 3. Find a customer | Customers are found by name or phone. Here are two customers called Bilal with nearly the same name, which is exactly why the shop goes by phone number. | 12 s |
| L04 | 4. Register: duplicate phone | A new customer walks in. If I enter a phone that's already registered, the database's unique constraint refuses it, and the app says whose number it is, so a family member can be added under that account instead. | 16 s |
| L05 | 4. Register: saved | With his own number, he's registered. | 3 s |
| L06 | 5. Measurements | Each garment type has its own measurements. Saving calls the stored procedure s-p record measurements, which adds a dated record for each value, so the history is kept. | 13 s |
| L07 | 6. New order: filling it in | The order records the cloth the customer brought, what to make from it, and the design options, with his measurements shown right here for the cutter. | 12 s |
| L08 | 6. New order: booked | Book order is a single call to s-p create order, which saves the order, fabric, garment and options together, or nothing at all. | 10 s |
| L09 | 7. Remove the only garment | An order can't lose its last garment; a trigger stops that. | 5 s |
| L10 | 7. Assign a worker | Only available workers can be given work, so Nadeem, who is marked unavailable, isn't offered. | 7 s |
| L11 | 7. Cutting | When the garment moves to cutting, a trigger moves the whole order with it. | 6 s |
| L12 | 7. Completed and ready | Once every garment is completed, the order becomes ready by itself. It still can't be delivered until it's paid. | 9 s |
| L13 | 7. Paid and delivered | Once it's paid, it's delivered. | 3 s |
| L14 | 8. Remove a garment | Order 5 hasn't started, so a garment can still be removed, and the database recounts the order's garments. | 8 s |
| L15 | 9. Direct SQL refused | These rules aren't only in the screens. Even a direct SQL update is refused by the trigger, so the data stays correct whatever changes it. | 10 s |
| L16 | 10. Closing | That's TailorFlow: from the counter to delivery, with the rules kept by the database. Thank you. | 7 s |

Read the procedure names as written in the table ("s-p record measurements", "s-p create order"); on screen they appear as `sp_record_measurements` and `sp_create_order`.

## Extras

| ID | Shot | Line | About |
| --- | --- | --- | --- |
| E01 | New alteration | Delivered orders can come back for alterations. An alteration is linked to the original order, and the database only allows one for a delivered order of the same customer. | 12 s |
| E02 | Family member | Families often share one phone. A family member is added under the main account, with their own measurements and orders, and listed on the main account's profile. | 11 s |
| E03 | Phone layout | The tailor often works from a phone, so every screen also works at phone width, with the menu at the bottom. | 8 s |
| E04 | Connection banner | If the API or the database goes down, the app says so straight away, and carries on once it's back. | 8 s |
| E05 | Cancel rules | An order can be cancelled only before cutting starts. Order 10 is still booked, so it can be cancelled. Order 4 is already being cut, so the option isn't there. | 12 s |
| E06 | Garment types | The tailor sets up the garment types: each has its own measurements and design options, such as collar and daman styles. | 9 s |
| E07 | Measurement history | Measurements are never overwritten. Each value keeps its history, so the tailor can see how a customer's size has changed. | 9 s |
| E08 | Workers | Workers can be filtered by role and availability, and each worker's page lists the garments they're working on right now. | 9 s |

## The full text, in order

For reading straight through in a rehearsal. In the files, each paragraph is one line ID.

**L01.** This is TailorFlow, an order and workshop system for a gents' tailor shop. It's a React web app with an Express API, and every business rule is enforced inside PostgreSQL. It has one user, the master tailor, who runs the counter and the workshop.

**L02.** The home page is what the tailor sees each morning: orders due today, this week, overdue, and ready for pickup. The upcoming list comes from a database view, and it flags Order 11 as a day overdue.

**L03.** Customers are found by name or phone. Here are two customers called Bilal with nearly the same name, which is exactly why the shop goes by phone number.

**L04.** A new customer walks in. If I enter a phone that's already registered, the database's unique constraint refuses it, and the app says whose number it is, so a family member can be added under that account instead.

**L05.** With his own number, he's registered.

**L06.** Each garment type has its own measurements. Saving calls the stored procedure s-p record measurements, which adds a dated record for each value, so the history is kept.

**L07.** The order records the cloth the customer brought, what to make from it, and the design options, with his measurements shown right here for the cutter.

**L08.** Book order is a single call to s-p create order, which saves the order, fabric, garment and options together, or nothing at all.

**L09.** An order can't lose its last garment; a trigger stops that.

**L10.** Only available workers can be given work, so Nadeem, who is marked unavailable, isn't offered.

**L11.** When the garment moves to cutting, a trigger moves the whole order with it.

**L12.** Once every garment is completed, the order becomes ready by itself. It still can't be delivered until it's paid.

**L13.** Once it's paid, it's delivered.

**L14.** Order 5 hasn't started, so a garment can still be removed, and the database recounts the order's garments.

**L15.** These rules aren't only in the screens. Even a direct SQL update is refused by the trigger, so the data stays correct whatever changes it.

**L16.** That's TailorFlow: from the counter to delivery, with the rules kept by the database. Thank you.

**E01.** Delivered orders can come back for alterations. An alteration is linked to the original order, and the database only allows one for a delivered order of the same customer.

**E02.** Families often share one phone. A family member is added under the main account, with their own measurements and orders, and listed on the main account's profile.

**E03.** The tailor often works from a phone, so every screen also works at phone width, with the menu at the bottom.

**E04.** If the API or the database goes down, the app says so straight away, and carries on once it's back.

**E05.** An order can be cancelled only before cutting starts. Order 10 is still booked, so it can be cancelled. Order 4 is already being cut, so the option isn't there.

**E06.** The tailor sets up the garment types: each has its own measurements and design options, such as collar and daman styles.

**E07.** Measurements are never overwritten. Each value keeps its history, so the tailor can see how a customer's size has changed.

**E08.** Workers can be filtered by role and availability, and each worker's page lists the garments they're working on right now.
