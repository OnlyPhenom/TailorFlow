-- =====================================================================
--  TailorFlow: business rule checks
--
--  Run right after database/tailorflow.sql (it relies on that script's
--  sample data and the ids it produces). Each check below tries to break
--  one rule, and the database must refuse. Every row in the result should
--  start with PASS. Nothing is saved: the whole file runs inside a
--  transaction that is rolled back at the end.
--
--    psql -U postgres -d tailorflow -f database/rule_checks.sql
--
--  Sample ids used below:
--    order 1  Bilal Ahmed, delivered        order 5  Haris Qureshi, booked (4 garments)
--    order 2  Saad Mirza, ready + paid      order 8  Adeel Khan, stitching
--    order 3  Bilal Ahmed, stitching        order 9  Faisal Iqbal, cancelled
--    order 4  Usman Tariq, cutting          order 10 Bilal Ahmad, booked (1 garment)
--    order 11 Zain Ahmed (Bilal Ahmed's son), stitching, overdue
--    garment 6 = order 3, being stitched    garment 9 = order 5, not started, Collar: None
--    garment 21 = only garment of order 10  fabric 1 = belongs to order 1
--    garment 1 = order 1 (delivered), Collar: Band
--    garment 20 = only garment of order 9 (cancelled)
--    fabric 8 = belongs to order 5 (open), used by garments 9 and 11
--    fabric 9 = belongs to order 5 (open), used by garments 10 and 12
--    fabric 6 = belongs to order 3, used only by garment 7 (not started);
--               order 3's other garment, 6, uses fabric 5
--    customer 1 = Bilal Ahmed, a main account with two family members
--                 (sub accounts): Zain Ahmed and Owais Ahmed
--
--  Which checks prove which acceptance criterion (docs/product-backlog.md):
--
--  US-1.1 Tables, keys and constraints
--    Script creates everything, can be re-run   scripts/check-database.sh builds it twice
--    Tables match the final ERD                 checked against the ERD in US-9.3
--    Every PK, FK, UNIQUE and CHECK is named    37
--    Every table is in 3NF                      36 (garment); table by table in US-9.4
--    Garment reaches its order via its fabric   20, 36, 42
--    Worker phone unique; main/sub accounts     1, 2, 31, 32, 33, 34, 38
--    Dates, price, values, fixed status lists   4, 23, 24, 39, 40, 41, 68, 69
--    Garment type names unique, any capitals    35
--  US-1.2 Business rules enforced by triggers
--    Order status follows its garments          8, 25, 26
--    Cancel only before cutting                 5
--    Deliver only when ready and paid           6, 7
--    Remove a garment only if not started,
--      never the last one                       15, 16
--    One worker, available, needed to start     18, 19
--    Fabric in one order, garment uses its own  20, 42
--    Alteration of own delivered order          12, 13, 14
--    Delivered and cancelled orders locked      9, 17, 43, 44, 46, 47, 48, 51, 52
--    number_of_garments matches the real count  27, 50
--    Options fit the type, one per category     21, 22, 49
--  US-1.3 Stored procedures
--    sp_create_order: all or nothing            10, 11, and server/test/procedures.test.js
--    sp_record_measurements: blanks skipped     23, 24, and server/test/procedures.test.js
--  US-1.7 Every fabric is used by at least one garment
--    Last garment can't be removed or moved     70, 71
--    A fabric can't be added without a garment  72
--    Checked on save: fabric and garment added
--      or removed together; sp_create_order     73, 74, 75, 76
-- =====================================================================

BEGIN;

-- Runs a statement that should be refused. PASS if the database raises an
-- error (its message is shown), FAIL if the statement was allowed. An
-- allowed change is undone, so one failing check can't affect the others.
CREATE FUNCTION pg_temp.must_fail(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    BEGIN
        EXECUTE p_sql;
        RAISE EXCEPTION USING ERRCODE = 'U0001', MESSAGE = 'undo';
    EXCEPTION
        WHEN SQLSTATE 'U0001' THEN RETURN 'FAIL  the database allowed it';
        WHEN OTHERS THEN RETURN 'PASS  refused: ' || SQLERRM;
    END;
END;
$$;

-- Like must_fail, but only PASS if the database refused for the expected
-- reason: its message must contain p_reason. Used where the statement would
-- also break another rule, so a refusal alone wouldn't prove this one.
CREATE FUNCTION pg_temp.must_fail_with(p_sql TEXT, p_reason TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    BEGIN
        EXECUTE p_sql;
        RAISE EXCEPTION USING ERRCODE = 'U0001', MESSAGE = 'undo';
    EXCEPTION
        WHEN SQLSTATE 'U0001' THEN RETURN 'FAIL  the database allowed it';
        WHEN OTHERS THEN
            IF strpos(SQLERRM, p_reason) > 0 THEN
                RETURN 'PASS  refused: ' || SQLERRM;
            END IF;
            RETURN 'FAIL  refused for another reason: ' || SQLERRM;
    END;
END;
$$;

-- Runs a statement that should be allowed, then undoes it so the other
-- checks still see the sample data. PASS if it ran, FAIL if it was refused.
CREATE FUNCTION pg_temp.must_work(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    BEGIN
        EXECUTE p_sql;
        RAISE EXCEPTION USING ERRCODE = 'U0001', MESSAGE = 'undo';
    EXCEPTION
        WHEN SQLSTATE 'U0001' THEN RETURN 'PASS  allowed (and undone)';
        WHEN OTHERS THEN RETURN 'FAIL  refused: ' || SQLERRM;
    END;
END;
$$;

-- Makes a change, reads one value with p_query, then undoes the change.
-- Used to see how a view reacts to data the sample doesn't have.
CREATE FUNCTION pg_temp.value_after(p_change TEXT, p_query TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
    v_result TEXT;
BEGIN
    BEGIN
        EXECUTE p_change;
        EXECUTE p_query INTO v_result;
        RAISE EXCEPTION USING ERRCODE = 'U0001', MESSAGE = 'undo';
    EXCEPTION
        WHEN SQLSTATE 'U0001' THEN NULL;
        WHEN OTHERS THEN RETURN 'error: ' || SQLERRM;
    END;
    RETURN v_result;
END;
$$;

-- Compares a value the database worked out with what it should be.
CREATE FUNCTION pg_temp.must_equal(p_actual TEXT, p_expected TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT CASE WHEN p_actual IS NOT DISTINCT FROM p_expected
                THEN 'PASS  got ' || p_expected
                ELSE 'FAIL  expected ' || p_expected || ' but got ' || COALESCE(p_actual, 'NULL') END;
$$;

SELECT rule, result FROM (VALUES

-- Customers ------------------------------------------------------------
( 1, 'A customer''s phone number must be unique',
     pg_temp.must_fail($q$ INSERT INTO customer (name, phone, address)
                           VALUES ('Ali Raza', '03000000103', 'Block 6, PECHS') $q$)),
( 2, 'A phone number must be 11 digits starting with 03',
     pg_temp.must_fail($q$ INSERT INTO customer (name, phone, address)
                           VALUES ('Ali Raza', '0300-112233', 'Block 6, PECHS') $q$)),
( 3, 'A customer is not added until all details are entered',
     pg_temp.must_fail($q$ INSERT INTO customer (name, phone, address)
                           VALUES ('Ali Raza', '03000000999', '   ') $q$)),

-- Orders ---------------------------------------------------------------
( 4, 'Delivery date must be on or after the order date',
     pg_temp.must_fail($q$ UPDATE orders SET delivery_date = order_date - 1 WHERE order_id = 5 $q$)),
( 5, 'An order can''t be cancelled once cutting has started',
     pg_temp.must_fail($q$ UPDATE orders SET status = 'cancelled' WHERE order_id = 4 $q$)),
( 6, 'An order can''t be delivered before every garment is completed',
     pg_temp.must_fail($q$ UPDATE orders SET payment_status = 'paid', status = 'delivered' WHERE order_id = 3 $q$)),
( 7, 'An order can''t be finished until payment is marked paid',
     pg_temp.must_fail($q$ UPDATE orders SET payment_status = 'advance', status = 'delivered' WHERE order_id = 2 $q$)),
( 8, 'An order is only ready when every garment is completed',
     pg_temp.must_fail($q$ UPDATE orders SET status = 'ready' WHERE order_id = 5 $q$)),
( 9, 'A delivered order can no longer be changed',
     pg_temp.must_fail($q$ UPDATE orders SET total_price = 1 WHERE order_id = 1 $q$)),
(10, 'An order is not added without garments',
     pg_temp.must_fail($q$ CALL sp_create_order(5, 'new', NULL, CURRENT_DATE, CURRENT_DATE + 7, 1000, 'unpaid',
                           '[{"fabric_type":"Lawn","color":"White"}]', '[]', NULL) $q$)),
(11, 'An order is not added if a fabric is left unused',
     pg_temp.must_fail($q$ CALL sp_create_order(5, 'new', NULL, CURRENT_DATE, CURRENT_DATE + 7, 1000, 'unpaid',
                           '[{"fabric_type":"Lawn","color":"White"},{"fabric_type":"Silk","color":"Red"}]',
                           '[{"garment_type_id":2,"fabric_index":0}]', NULL) $q$)),
(12, 'An alteration must name its original order',
     pg_temp.must_fail($q$ INSERT INTO orders (customer_id, order_type, delivery_date)
                           VALUES (1, 'alteration', CURRENT_DATE + 3) $q$)),
(13, 'Only a delivered order can be altered',
     pg_temp.must_fail($q$ CALL sp_create_order(1, 'alteration', 3, CURRENT_DATE, CURRENT_DATE + 3, 500, 'unpaid',
                           '[{"fabric_type":"Customer''s garment","color":"White"}]',
                           '[{"garment_type_id":1,"fabric_index":0}]', NULL) $q$)),
(14, 'An alteration must be of the same customer''s order',
     pg_temp.must_fail($q$ CALL sp_create_order(2, 'alteration', 1, CURRENT_DATE, CURRENT_DATE + 3, 500, 'unpaid',
                           '[{"fabric_type":"Customer''s garment","color":"White"}]',
                           '[{"garment_type_id":1,"fabric_index":0}]', NULL) $q$)),

-- Garments -------------------------------------------------------------
(15, 'An item can only be removed if work on it has not started',
     pg_temp.must_fail($q$ DELETE FROM garment WHERE garment_id = 6 $q$)),
(16, 'An order must keep at least one garment',
     pg_temp.must_fail($q$ DELETE FROM garment WHERE garment_id = 21 $q$)),
(17, 'Garments of a cancelled order can''t be added or changed',
     pg_temp.must_fail($q$ INSERT INTO garment (fabric_id, garment_type_id) VALUES (15, 2) $q$)),
(18, 'An unavailable worker can''t be given new work',
     pg_temp.must_fail($q$ UPDATE garment SET worker_id = (SELECT worker_id FROM worker WHERE name = 'Nadeem')
                           WHERE garment_id = 9 $q$)),
(19, 'Work can''t start on a garment without a worker',
     pg_temp.must_fail($q$ UPDATE garment SET status = 'cutting' WHERE garment_id = 9 $q$)),
(20, 'A fabric belongs to at most one order',
     pg_temp.must_fail($q$ UPDATE garment SET fabric_id = 1 WHERE garment_id = 9 $q$)),
(21, 'Only one option per category for a garment',
     pg_temp.must_fail($q$ INSERT INTO garment_customization (garment_id, option_id)
                           SELECT 9, option_id FROM customization_option
                           WHERE garment_type_id = 1 AND category = 'Collar' AND option_name = 'Shirt' $q$)),
(22, 'An option must be offered for the garment''s type',
     pg_temp.must_fail($q$ INSERT INTO garment_customization (garment_id, option_id)
                           SELECT 9, option_id FROM customization_option
                           WHERE garment_type_id = 2 AND category = 'Placket' AND option_name = 'Hidden' $q$)),

-- Measurements ---------------------------------------------------------
(23, 'A measurement must be a positive number',
     pg_temp.must_fail($q$ CALL sp_record_measurements(1, '[{"garment_measurement_id":2,"value":-5}]', NULL) $q$)),
(24, 'A measurement unit is in or cm',
     pg_temp.must_fail($q$ CALL sp_record_measurements(1, '[{"garment_measurement_id":2,"value":40,"unit":"ft"}]', NULL) $q$)),

-- Things the database works out by itself ------------------------------
(25, 'Order 2 became ready by itself when all garments were completed',
     pg_temp.must_equal((SELECT status FROM orders WHERE order_id = 2), 'ready')),
(26, 'Order 8 (garments at mixed stages) shows stitching',
     pg_temp.must_equal((SELECT status FROM orders WHERE order_id = 8), 'stitching')),
(27, 'Order 5 counts its own garments',
     pg_temp.must_equal((SELECT number_of_garments::TEXT FROM orders WHERE order_id = 5), '4')),
(28, 'Old measurements are kept as history (Bilal has 2 chest values)',
     pg_temp.must_equal((SELECT count(*)::TEXT FROM measurement m
                         JOIN garment_measurement gm USING (garment_measurement_id)
                         WHERE m.customer_id = 1 AND gm.garment_type_id = 1 AND gm.measurement_name = 'Chest'), '2')),
(29, 'The latest-measurements view shows the newest chest value (42)',
     pg_temp.must_equal((SELECT value::INT::TEXT FROM vw_latest_measurements
                         WHERE customer_id = 1 AND type_name = 'Shalwar Kameez' AND measurement_name = 'Chest'), '42')),
(30, 'Upcoming deliveries lists the 6 open orders due within a week, overdue order 11 included',
     pg_temp.must_equal((SELECT string_agg(order_id::TEXT, ',' ORDER BY order_id) FROM vw_upcoming_orders), '2,4,5,7,8,11')),

-- Tables, keys and constraints (US-1.1) --------------------------------
(31, 'A family member has no phone of their own (uses the main account''s)',
     pg_temp.must_fail($q$ INSERT INTO customer (main_account_id, name, phone)
                           VALUES (1, 'Hamza Ahmed', '03000000999') $q$)),
(32, 'A main account needs a phone and an address',
     pg_temp.must_fail($q$ INSERT INTO customer (name, address) VALUES ('Ali Raza', 'Block 6, PECHS') $q$)),
(33, 'A family member can''t have family members of their own',
     pg_temp.must_fail($q$ INSERT INTO customer (main_account_id, name)
                           SELECT customer_id, 'Ali Ahmed' FROM customer
                           WHERE  name = 'Zain Ahmed' $q$)),
(34, 'A customer with family members can''t become a family member',
     pg_temp.must_fail($q$ UPDATE customer SET main_account_id = 2, phone = NULL, address = NULL
                           WHERE customer_id = 1 $q$)),
(35, 'Garment type names are unique regardless of capitals and spaces',
     pg_temp.must_fail($q$ INSERT INTO garment_type (type_name) VALUES (' kurta ') $q$)),
(36, 'A garment reaches its order through its fabric (garment has no order_id)',
     pg_temp.must_equal((SELECT count(*)::TEXT FROM information_schema.columns
                         WHERE table_schema = 'public' AND table_name = 'garment'
                           AND column_name = 'order_id'), '0')),
(37, 'Every primary key, foreign key, UNIQUE and CHECK constraint has a chosen name',
     pg_temp.must_equal((SELECT COALESCE(string_agg(conname, ', '), 'none') FROM pg_constraint
                         WHERE connamespace = 'public'::regnamespace
                           AND contype IN ('p', 'f', 'u', 'c')
                           AND conname ~ '(_pkey|_fkey|_key|_check|_excl)$'), 'none')),
(38, 'A worker''s phone number must be unique',
     pg_temp.must_fail($q$ INSERT INTO worker (name, phone, role) VALUES ('Tariq', '03000000201', 'cutter') $q$)),
(39, 'An order''s price can''t be negative',
     pg_temp.must_fail($q$ UPDATE orders SET total_price = -1 WHERE order_id = 5 $q$)),
(40, 'A garment''s status comes from a fixed list',
     pg_temp.must_fail($q$ UPDATE garment SET status = 'lost' WHERE garment_id = 6 $q$)),
(41, 'A payment status comes from a fixed list',
     pg_temp.must_fail($q$ UPDATE orders SET payment_status = 'free' WHERE order_id = 5 $q$)),

-- Business rules enforced by triggers (US-1.2) -------------------------
(42, 'A fabric can''t be moved to another order',
     pg_temp.must_fail($q$ UPDATE fabric SET order_id = 3 WHERE fabric_id = 8 $q$)),
(43, 'A fabric can''t be added to a delivered order',
     pg_temp.must_fail($q$ INSERT INTO fabric (order_id, fabric_type, color) VALUES (1, 'Lawn', 'Blue') $q$)),
(44, 'A fabric of a delivered order can''t be changed',
     pg_temp.must_fail($q$ UPDATE fabric SET color = 'Red' WHERE fabric_id = 1 $q$)),
(45, 'A fabric of an open order can still be corrected',
     pg_temp.must_work($q$ UPDATE fabric SET color = 'Off-white' WHERE fabric_id = 8 $q$)),
(46, 'Options of a delivered order''s garment can''t be removed',
     pg_temp.must_fail($q$ DELETE FROM garment_customization WHERE garment_id = 1 $q$)),
(47, 'Options of a delivered order''s garment can''t be swapped',
     pg_temp.must_fail($q$ UPDATE garment_customization SET option_id = 10
                           WHERE garment_id = 1 AND option_id = 11 $q$)),
(48, 'Options can''t be added to a cancelled order''s garment',
     pg_temp.must_fail_with($q$ INSERT INTO garment_customization (garment_id, option_id) VALUES (20, 15) $q$,
                            'is cancelled')),
(49, 'An option can be swapped for another of the same category (Collar: None to Band)',
     pg_temp.must_work($q$ UPDATE garment_customization SET option_id = 11
                           WHERE garment_id = 9 AND option_id = 9 $q$)),
(50, 'Every order''s number_of_garments matches its real garment count',
     pg_temp.must_equal((SELECT count(*)::TEXT FROM orders o
                         WHERE o.number_of_garments <> (SELECT count(*) FROM garment g
                                                        JOIN fabric f ON f.fabric_id = g.fabric_id
                                                        WHERE f.order_id = o.order_id)), '0')),
(51, 'A garment of a delivered order can''t be changed',
     pg_temp.must_fail($q$ UPDATE garment SET notes = 'Changed after delivery' WHERE garment_id = 1 $q$)),
(52, 'A garment of a cancelled order can''t be removed',
     pg_temp.must_fail_with($q$ DELETE FROM garment WHERE garment_id = 20 $q$, 'is cancelled')),

-- Views (US-1.4) -------------------------------------------------------
(53, 'Upcoming deliveries include an overdue order, with negative days left',
     pg_temp.must_equal(pg_temp.value_after(
         $q$ UPDATE orders SET order_date = CURRENT_DATE - 10, delivery_date = CURRENT_DATE - 2 WHERE order_id = 5 $q$,
         $q$ SELECT days_left::TEXT FROM vw_upcoming_orders WHERE order_id = 5 $q$), '-2')),
(54, 'Upcoming deliveries include an order due in exactly 7 days',
     pg_temp.must_equal(pg_temp.value_after(
         $q$ UPDATE orders SET delivery_date = CURRENT_DATE + 7 WHERE order_id = 3 $q$,
         $q$ SELECT count(*)::TEXT FROM vw_upcoming_orders WHERE order_id = 3 $q$), '1')),
(55, 'Upcoming deliveries leave out an order due in 8 days',
     pg_temp.must_equal(pg_temp.value_after(
         $q$ UPDATE orders SET delivery_date = CURRENT_DATE + 8 WHERE order_id = 3 $q$,
         $q$ SELECT count(*)::TEXT FROM vw_upcoming_orders WHERE order_id = 3 $q$), '0')),
(56, 'A family member''s upcoming order shows the main account''s phone',
     pg_temp.must_equal(pg_temp.value_after(
         $q$ DO $d$
             DECLARE v_member INT; v_order INT;
             BEGIN
                 INSERT INTO customer (main_account_id, name) VALUES (1, 'Hamza Ahmed')
                 RETURNING customer_id INTO v_member;
                 CALL sp_create_order(v_member, 'new', NULL, CURRENT_DATE, CURRENT_DATE + 3, 1500, 'unpaid',
                      '[{"fabric_type":"Lawn","color":"White"}]', '[{"garment_type_id":1,"fabric_index":0}]', v_order);
             END $d$ $q$,
         $q$ SELECT phone FROM vw_upcoming_orders WHERE customer_name = 'Hamza Ahmed' $q$), '03000000101')),
(57, 'A measurement recorded again today replaces the older value in the latest view',
     pg_temp.must_equal(pg_temp.value_after(
         $q$ CALL sp_record_measurements(1, '[{"garment_measurement_id":2,"value":43}]', NULL) $q$,
         $q$ SELECT value::INT::TEXT FROM vw_latest_measurements
             WHERE customer_id = 1 AND garment_measurement_id = 2 $q$), '43')),
(58, 'The latest-measurements view has one row per customer and measurement',
     pg_temp.must_equal((SELECT count(*)::TEXT FROM vw_latest_measurements),
                        (SELECT count(DISTINCT (customer_id, garment_measurement_id))::TEXT FROM measurement))),
(59, 'Garment details list every garment, with or without a worker',
     pg_temp.must_equal((SELECT count(*)::TEXT FROM vw_garment_details),
                        (SELECT count(*)::TEXT FROM garment))),
(60, 'Garment details show the order, type, fabric, worker and options (garment 1)',
     pg_temp.must_equal((SELECT concat_ws(' | ', order_id, type_name, fabric_type, color, worker_name, options)
                         FROM vw_garment_details WHERE garment_id = 1),
                        '1 | Shalwar Kameez | Wash & wear | White | Rashid | Collar: Band, Cuff: Square, Daman: Round, Pockets: Side')),
(61, 'A garment with no options shows blank options, not NULL (garment 14)',
     pg_temp.must_equal((SELECT options FROM vw_garment_details WHERE garment_id = 14), '')),

-- Sample data (US-1.5) -------------------------------------------------
(62, 'Sample customers: 8 main accounts, one of them with 2 family members',
     pg_temp.must_equal((SELECT count(*) FILTER (WHERE main_account_id IS NULL) || ' main accounts, '
                              || count(*) FILTER (WHERE main_account_id IS NOT NULL) || ' family members of '
                              || count(DISTINCT main_account_id) || ' account'
                         FROM customer), '8 main accounts, 2 family members of 1 account')),
(63, 'Sample workers: 5, one of them unavailable',
     pg_temp.must_equal((SELECT count(*) || ' workers, ' || count(*) FILTER (WHERE NOT available) || ' unavailable'
                         FROM worker), '5 workers, 1 unavailable')),
(64, 'Sample garment types: 5, each with measurement fields and design options',
     pg_temp.must_equal((SELECT count(*)::TEXT FROM garment_type gt
                         WHERE EXISTS (SELECT 1 FROM garment_measurement gm WHERE gm.garment_type_id = gt.garment_type_id)
                           AND EXISTS (SELECT 1 FROM customization_option co WHERE co.garment_type_id = gt.garment_type_id)),
                        '5')),
(65, 'Sample orders: at least one at every status, plus an alteration',
     pg_temp.must_equal((SELECT string_agg(DISTINCT status, ', ' ORDER BY status)
                              || ' + ' || count(*) FILTER (WHERE order_type = 'alteration') || ' alteration'
                         FROM orders),
                        'booked, cancelled, cutting, delivered, ready, stitching + 1 alteration')),
(66, 'Sample dates follow today: upcoming deliveries include overdue and not-yet-due orders',
     pg_temp.must_equal((SELECT count(*) FILTER (WHERE days_left < 0) || ' overdue, '
                              || count(*) FILTER (WHERE days_left >= 0) || ' due within a week'
                         FROM vw_upcoming_orders), '1 overdue, 5 due within a week')),
(67, 'Sample phone numbers are all dummies (0300-00001xx customers, 0300-00002xx workers)',
     pg_temp.must_equal((SELECT (SELECT count(*) FROM customer WHERE phone !~ '^030000001[0-9]{2}$')
                              + (SELECT count(*) FROM worker   WHERE phone !~ '^030000002[0-9]{2}$'))::TEXT, '0')),

-- Remaining fixed lists (US-1.6) ---------------------------------------
(68, 'An order''s status comes from a fixed list',
     pg_temp.must_fail($q$ UPDATE orders SET status = 'lost' WHERE order_id = 5 $q$)),
(69, 'An order''s type comes from a fixed list (new or alteration)',
     pg_temp.must_fail_with($q$ INSERT INTO orders (customer_id, order_type, delivery_date)
                                VALUES (4, 'repair', CURRENT_DATE + 3) $q$, 'chk_orders_type')),

-- Every fabric is used by at least one garment (US-1.7) ----------------
-- This rule is checked when the change is saved, not after each
-- statement. These checks never save, so each one ends with
-- SET CONSTRAINTS ALL IMMEDIATE to run the check at that point.
(70, 'A fabric''s last garment can''t be removed while the fabric stays',
     pg_temp.must_fail_with($q$ DELETE FROM garment WHERE garment_id = 7;
                                SET CONSTRAINTS ALL IMMEDIATE $q$, 'isn''t used by any garment')),
(71, 'A fabric''s last garments can''t all be moved to another fabric',
     pg_temp.must_fail_with($q$ UPDATE garment SET fabric_id = 8 WHERE fabric_id = 9;
                                SET CONSTRAINTS ALL IMMEDIATE $q$, 'isn''t used by any garment')),
(72, 'A fabric can''t be added to an order without a garment made from it',
     pg_temp.must_fail_with($q$ INSERT INTO fabric (order_id, fabric_type, color) VALUES (5, 'Lawn', 'Grey');
                                SET CONSTRAINTS ALL IMMEDIATE $q$, 'isn''t used by any garment')),
(73, 'A fabric can be added together with a garment made from it',
     pg_temp.must_work($q$ WITH f AS (INSERT INTO fabric (order_id, fabric_type, color)
                                      VALUES (5, 'Lawn', 'Grey') RETURNING fabric_id)
                           INSERT INTO garment (fabric_id, garment_type_id) SELECT fabric_id, 1 FROM f;
                           SET CONSTRAINTS ALL IMMEDIATE $q$)),
(74, 'A fabric can be removed together with its last garment',
     pg_temp.must_work($q$ DELETE FROM garment WHERE garment_id = 7;
                           DELETE FROM fabric WHERE fabric_id = 6;
                           SET CONSTRAINTS ALL IMMEDIATE $q$)),
(75, 'A garment can move to another fabric when its old fabric keeps a garment',
     pg_temp.must_work($q$ UPDATE garment SET fabric_id = 8 WHERE garment_id = 10;
                           SET CONSTRAINTS ALL IMMEDIATE $q$)),
(76, 'sp_create_order adds fabrics before their garments and still passes the check',
     pg_temp.must_work($q$ DO $do$ DECLARE v_order INT; BEGIN
                               CALL sp_create_order(4, 'new', NULL, CURRENT_DATE, CURRENT_DATE + 10, 5000, 'advance',
                                    '[{"fabric_type":"Lawn","color":"White"},{"fabric_type":"Cotton","color":"Grey"}]',
                                    '[{"garment_type_id":1,"fabric_index":0},{"garment_type_id":1,"fabric_index":1}]',
                                    v_order);
                           END $do$;
                           SET CONSTRAINTS ALL IMMEDIATE $q$))

) AS checks(n, rule, result)
ORDER BY n;

ROLLBACK;
