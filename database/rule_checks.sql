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
--    order 1  Bilal Ahmed, delivered        order 5  Hira Qureshi, booked (4 garments)
--    order 2  Sana Mirza, ready + paid      order 8  Ayesha Khan, stitching
--    order 3  Bilal Ahmed, stitching        order 9  Faisal Iqbal, cancelled
--    order 4  Usman Tariq, cutting          order 10 Bilal Ahmad, booked (1 garment)
--    garment 6 = order 3, being stitched    garment 9 = order 5, not started, Collar: None
--    garment 21 = only garment of order 10  fabric 1 = belongs to order 1
--    customer 1 = Bilal Ahmed, a main account (a family member is added
--                 to it below, for the account checks)
-- =====================================================================

BEGIN;

-- Runs a statement that should be refused. PASS if the database raises an
-- error (its message is shown), FAIL if the statement was allowed.
CREATE FUNCTION pg_temp.must_fail(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    BEGIN
        EXECUTE p_sql;
    EXCEPTION WHEN OTHERS THEN
        RETURN 'PASS  refused: ' || SQLERRM;
    END;
    RETURN 'FAIL  the database allowed it';
END;
$$;

-- Compares a value the database worked out with what it should be.
CREATE FUNCTION pg_temp.must_equal(p_actual TEXT, p_expected TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT CASE WHEN p_actual IS NOT DISTINCT FROM p_expected
                THEN 'PASS  got ' || p_expected
                ELSE 'FAIL  expected ' || p_expected || ' but got ' || COALESCE(p_actual, 'NULL') END;
$$;

-- A family member (sub account) of customer 1, used by checks 33 and 34
INSERT INTO customer (main_account_id, name) VALUES (1, 'Rule check family member');

SELECT rule, result FROM (VALUES

-- Customers ------------------------------------------------------------
( 1, 'A customer''s phone number must be unique',
     pg_temp.must_fail($q$ INSERT INTO customer (name, phone, address)
                           VALUES ('Ali Raza', '03001122334', 'Block 6, PECHS') $q$)),
( 2, 'A phone number must be 11 digits starting with 03',
     pg_temp.must_fail($q$ INSERT INTO customer (name, phone, address)
                           VALUES ('Ali Raza', '0300-112233', 'Block 6, PECHS') $q$)),
( 3, 'A customer is not added until all details are entered',
     pg_temp.must_fail($q$ INSERT INTO customer (name, phone, address)
                           VALUES ('Ali Raza', '03009998887', '   ') $q$)),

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
(30, 'Upcoming deliveries lists the 5 open orders due within a week',
     pg_temp.must_equal((SELECT string_agg(order_id::TEXT, ',' ORDER BY order_id) FROM vw_upcoming_orders), '2,4,5,7,8')),

-- Tables, keys and constraints (US-1.1) --------------------------------
(31, 'A family member has no phone of their own (uses the main account''s)',
     pg_temp.must_fail($q$ INSERT INTO customer (main_account_id, name, phone)
                           VALUES (1, 'Hamza Ahmed', '03009998887') $q$)),
(32, 'A main account needs a phone and an address',
     pg_temp.must_fail($q$ INSERT INTO customer (name, address) VALUES ('Ali Raza', 'Block 6, PECHS') $q$)),
(33, 'A family member can''t have family members of their own',
     pg_temp.must_fail($q$ INSERT INTO customer (main_account_id, name)
                           SELECT customer_id, 'Ali Ahmed' FROM customer
                           WHERE  name = 'Rule check family member' $q$)),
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
     pg_temp.must_fail($q$ INSERT INTO worker (name, phone, role) VALUES ('Tariq', '03015550101', 'cutter') $q$)),
(39, 'An order''s price can''t be negative',
     pg_temp.must_fail($q$ UPDATE orders SET total_price = -1 WHERE order_id = 5 $q$)),
(40, 'A garment''s status comes from a fixed list',
     pg_temp.must_fail($q$ UPDATE garment SET status = 'lost' WHERE garment_id = 6 $q$)),
(41, 'A payment status comes from a fixed list',
     pg_temp.must_fail($q$ UPDATE orders SET payment_status = 'free' WHERE order_id = 5 $q$))

) AS checks(n, rule, result)
ORDER BY n;

ROLLBACK;
