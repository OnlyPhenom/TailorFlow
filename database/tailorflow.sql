-- =====================================================================
--  TailorFlow: Tailor Management System
--  CS 341 Database Systems, Fall 2026
--  Ibrahim Siddiqui (31552), Ahmad Mustafa Khan (30496)
--
--  Creates every table, constraint, index, view, trigger and stored
--  procedure, then loads sample data. Safe to run again: it drops the
--  old objects first, so running it resets the database.
--
--  How to run
--    1. Create an empty database once:   CREATE DATABASE tailorflow;
--    2. Connect to it and run this file:
--         psql -U postgres -d tailorflow -f database/tailorflow.sql
--       or open it in pgAdmin's Query Tool (connected to tailorflow)
--       and press F5.
--
--  Sections
--    0. Clean up
--    1. Tables and constraints
--    2. Indexes
--    3. Views
--    4. Trigger functions and triggers (business rules)
--    5. Stored procedures
--    6. Sample data
-- =====================================================================

BEGIN;

-- Hide "does not exist, skipping" notices on the first run
SET LOCAL client_min_messages = warning;

-- =====================================================================
-- 0. CLEAN UP
-- =====================================================================
DROP VIEW IF EXISTS vw_garment_details;
DROP VIEW IF EXISTS vw_latest_measurements;
DROP VIEW IF EXISTS vw_upcoming_orders;

DROP TABLE IF EXISTS garment_customization, measurement, garment, fabric, orders,
                     customization_option, garment_measurement, garment_type,
                     worker, customer CASCADE;

DROP PROCEDURE IF EXISTS sp_create_order;
DROP PROCEDURE IF EXISTS sp_record_measurements;
DROP FUNCTION  IF EXISTS fn_customer_rules;
DROP FUNCTION  IF EXISTS fn_derive_order_status;
DROP FUNCTION  IF EXISTS fn_orders_rules;
DROP FUNCTION  IF EXISTS fn_fabric_rules;
DROP FUNCTION  IF EXISTS fn_garment_rules;
DROP FUNCTION  IF EXISTS fn_garment_delete_rules;
DROP FUNCTION  IF EXISTS fn_fabric_has_garment;
DROP FUNCTION  IF EXISTS fn_garment_sync_order;
DROP FUNCTION  IF EXISTS fn_customization_rules;


-- =====================================================================
-- 1. TABLES AND CONSTRAINTS
--    All tables are in 3NF: every non-key column depends only on its
--    table's primary key. number_of_garments in orders is a stored
--    count kept correct by a trigger, so the order list doesn't have
--    to count garments on every read.
-- =====================================================================

-- A person the shop makes clothes for. A customer is either:
--   * a main account: holds the family's phone (unique) and address, or
--   * a sub account: a family member linked to one main account, with no
--     phone or address of its own (it uses the main account's).
-- customer_id is the key; the phone is only how the tailor finds the family.
-- Sub accounts go one level deep only (checked by trg_customer_rules).
CREATE TABLE customer (
    customer_id      INT GENERATED ALWAYS AS IDENTITY,
    main_account_id  INT,
    name             VARCHAR(100) NOT NULL,
    phone            VARCHAR(11),
    address          VARCHAR(255),
    date_registered  DATE         NOT NULL DEFAULT CURRENT_DATE,
    CONSTRAINT pk_customer          PRIMARY KEY (customer_id),
    CONSTRAINT fk_customer_main     FOREIGN KEY (main_account_id) REFERENCES customer (customer_id),
    CONSTRAINT uq_customer_phone    UNIQUE (phone),
    CONSTRAINT chk_customer_phone   CHECK (phone ~ '^03[0-9]{9}$'),
    CONSTRAINT chk_customer_name    CHECK (btrim(name) <> ''),
    CONSTRAINT chk_customer_addr    CHECK (btrim(address) <> ''),
    CONSTRAINT chk_customer_not_own_main CHECK (main_account_id <> customer_id),
    -- a main account has a phone and an address; a sub account has neither
    CONSTRAINT chk_customer_account CHECK (
        (main_account_id IS NULL     AND phone IS NOT NULL AND address IS NOT NULL) OR
        (main_account_id IS NOT NULL AND phone IS NULL     AND address IS NULL))
);

-- Someone who works on garments. role says what kind of work they do.
CREATE TABLE worker (
    worker_id  INT GENERATED ALWAYS AS IDENTITY,
    name       VARCHAR(100) NOT NULL,
    phone      VARCHAR(11)  NOT NULL,
    role       VARCHAR(20)  NOT NULL,
    available  BOOLEAN      NOT NULL DEFAULT TRUE,
    CONSTRAINT pk_worker        PRIMARY KEY (worker_id),
    CONSTRAINT uq_worker_phone  UNIQUE (phone),
    CONSTRAINT chk_worker_phone CHECK (phone ~ '^03[0-9]{9}$'),
    CONSTRAINT chk_worker_name  CHECK (btrim(name) <> ''),
    CONSTRAINT chk_worker_role  CHECK (role IN ('cutter', 'stitcher', 'embroiderer', 'finisher'))
);

-- A kind of garment the shop makes, e.g. Shalwar Kameez.
CREATE TABLE garment_type (
    garment_type_id  INT GENERATED ALWAYS AS IDENTITY,
    type_name        VARCHAR(50) NOT NULL,
    CONSTRAINT pk_garment_type       PRIMARY KEY (garment_type_id),
    CONSTRAINT chk_garment_type_name CHECK (btrim(type_name) <> '')
);
-- Names are unique regardless of capitals and outer spaces, so "Kurta"
-- and "kurta " can't both exist. A UNIQUE constraint can't compare
-- lower-cased values, so this is a named unique index instead.
CREATE UNIQUE INDEX uq_garment_type_name ON garment_type (lower(btrim(type_name)));

-- The measurements a garment type needs (Chest, Sleeve, ...).
CREATE TABLE garment_measurement (
    garment_measurement_id  INT GENERATED ALWAYS AS IDENTITY,
    garment_type_id         INT         NOT NULL,
    measurement_name        VARCHAR(50) NOT NULL,
    CONSTRAINT pk_garment_measurement  PRIMARY KEY (garment_measurement_id),
    CONSTRAINT fk_gm_garment_type      FOREIGN KEY (garment_type_id) REFERENCES garment_type (garment_type_id),
    CONSTRAINT uq_gm_type_name         UNIQUE (garment_type_id, measurement_name),
    CONSTRAINT chk_gm_name             CHECK (btrim(measurement_name) <> '')
);

-- Design choices a garment type offers, grouped by category
-- (category 'Collar' with options 'Band' and 'Shirt').
CREATE TABLE customization_option (
    option_id        INT GENERATED ALWAYS AS IDENTITY,
    garment_type_id  INT         NOT NULL,
    category         VARCHAR(50) NOT NULL,
    option_name      VARCHAR(50) NOT NULL,
    CONSTRAINT pk_customization_option PRIMARY KEY (option_id),
    CONSTRAINT fk_co_garment_type      FOREIGN KEY (garment_type_id) REFERENCES garment_type (garment_type_id),
    CONSTRAINT uq_co_type_cat_name     UNIQUE (garment_type_id, category, option_name),
    CONSTRAINT chk_co_category         CHECK (btrim(category) <> ''),
    CONSTRAINT chk_co_option_name      CHECK (btrim(option_name) <> '')
);

-- An order placed by one customer. An alteration order points back to
-- the original order through original_order_id.
CREATE TABLE orders (
    order_id            INT GENERATED ALWAYS AS IDENTITY,
    customer_id         INT           NOT NULL,
    original_order_id   INT,
    order_type          VARCHAR(10)   NOT NULL DEFAULT 'new',
    order_date          DATE          NOT NULL DEFAULT CURRENT_DATE,
    delivery_date       DATE          NOT NULL,
    total_price         NUMERIC(10,2) NOT NULL DEFAULT 0,
    number_of_garments  INT           NOT NULL DEFAULT 0,
    status              VARCHAR(10)   NOT NULL DEFAULT 'booked',
    payment_status      VARCHAR(10)   NOT NULL DEFAULT 'unpaid',
    CONSTRAINT pk_orders              PRIMARY KEY (order_id),
    CONSTRAINT fk_orders_customer     FOREIGN KEY (customer_id)       REFERENCES customer (customer_id),
    CONSTRAINT fk_orders_original     FOREIGN KEY (original_order_id) REFERENCES orders (order_id),
    CONSTRAINT chk_orders_type        CHECK (order_type IN ('new', 'alteration')),
    -- an alteration must name its original order; a new order must not
    CONSTRAINT chk_orders_alteration  CHECK ((order_type = 'alteration') = (original_order_id IS NOT NULL)),
    CONSTRAINT chk_orders_not_self    CHECK (original_order_id <> order_id),
    -- business rule: delivery date must be on or after the order date
    CONSTRAINT chk_orders_dates       CHECK (delivery_date >= order_date),
    CONSTRAINT chk_orders_price       CHECK (total_price >= 0),
    CONSTRAINT chk_orders_count       CHECK (number_of_garments >= 0),
    -- business rule: an order is always in a valid status, 'booked' by default
    CONSTRAINT chk_orders_status      CHECK (status IN ('booked', 'cutting', 'stitching', 'ready', 'delivered', 'cancelled')),
    CONSTRAINT chk_orders_payment     CHECK (payment_status IN ('unpaid', 'advance', 'paid'))
);

-- Cloth the customer brings for one order. Tagged to that order only,
-- and any garment of the order can be made from it.
CREATE TABLE fabric (
    fabric_id    INT GENERATED ALWAYS AS IDENTITY,
    order_id     INT         NOT NULL,
    fabric_type  VARCHAR(50) NOT NULL,
    color        VARCHAR(30) NOT NULL,
    CONSTRAINT pk_fabric        PRIMARY KEY (fabric_id),
    CONSTRAINT fk_fabric_order  FOREIGN KEY (order_id) REFERENCES orders (order_id),
    CONSTRAINT chk_fabric_type  CHECK (btrim(fabric_type) <> ''),
    CONSTRAINT chk_fabric_color CHECK (btrim(color) <> '')
);

-- One piece of clothing, made from one fabric. At most one worker at a time.
-- A garment has no order_id of its own: it belongs to the order of its
-- fabric (Order 1-N Fabric 1-N Garment). Storing order_id here as well
-- would make it depend on fabric_id, which breaks 3NF (decision D12).
CREATE TABLE garment (
    garment_id       INT GENERATED ALWAYS AS IDENTITY,
    fabric_id        INT         NOT NULL,
    garment_type_id  INT         NOT NULL,
    worker_id        INT,
    status           VARCHAR(12) NOT NULL DEFAULT 'not_started',
    notes            TEXT,
    CONSTRAINT pk_garment          PRIMARY KEY (garment_id),
    CONSTRAINT fk_garment_type     FOREIGN KEY (garment_type_id) REFERENCES garment_type (garment_type_id),
    CONSTRAINT fk_garment_worker   FOREIGN KEY (worker_id)       REFERENCES worker (worker_id),
    CONSTRAINT fk_garment_fabric   FOREIGN KEY (fabric_id)       REFERENCES fabric (fabric_id),
    CONSTRAINT chk_garment_status  CHECK (status IN ('not_started', 'cutting', 'stitching', 'completed'))
);

-- The options chosen for a garment (many-to-many between garment and
-- customization_option). Removing a garment removes its choices too.
CREATE TABLE garment_customization (
    garment_id  INT NOT NULL,
    option_id   INT NOT NULL,
    CONSTRAINT pk_garment_customization PRIMARY KEY (garment_id, option_id),
    CONSTRAINT fk_gc_garment FOREIGN KEY (garment_id) REFERENCES garment (garment_id) ON DELETE CASCADE,
    CONSTRAINT fk_gc_option  FOREIGN KEY (option_id)  REFERENCES customization_option (option_id)
);

-- One recorded value for one measurement of one customer. Updating a
-- measurement adds a new dated row, so the history is kept and the
-- latest value is read through vw_latest_measurements.
CREATE TABLE measurement (
    measurement_id          INT GENERATED ALWAYS AS IDENTITY,
    customer_id             INT          NOT NULL,
    garment_measurement_id  INT          NOT NULL,
    value                   NUMERIC(5,2) NOT NULL,
    unit                    VARCHAR(2)   NOT NULL DEFAULT 'in',
    date_recorded           DATE         NOT NULL DEFAULT CURRENT_DATE,
    CONSTRAINT pk_measurement        PRIMARY KEY (measurement_id),
    CONSTRAINT fk_measurement_cust   FOREIGN KEY (customer_id)            REFERENCES customer (customer_id),
    CONSTRAINT fk_measurement_gm     FOREIGN KEY (garment_measurement_id) REFERENCES garment_measurement (garment_measurement_id),
    CONSTRAINT chk_measurement_value CHECK (value > 0),
    CONSTRAINT chk_measurement_unit  CHECK (unit IN ('in', 'cm'))
);


-- =====================================================================
-- 2. INDEXES
--    Primary keys and UNIQUE constraints are indexed automatically.
--    These cover the foreign keys and searches the app runs most.
-- =====================================================================
CREATE INDEX idx_orders_customer     ON orders (customer_id);
CREATE INDEX idx_orders_open_due     ON orders (delivery_date) WHERE status NOT IN ('delivered', 'cancelled');
CREATE INDEX idx_fabric_order        ON fabric (order_id);
CREATE INDEX idx_garment_fabric      ON garment (fabric_id);
CREATE INDEX idx_garment_worker      ON garment (worker_id);
CREATE INDEX idx_measurement_lookup  ON measurement (customer_id, garment_measurement_id, date_recorded DESC);
CREATE INDEX idx_customer_name       ON customer (lower(name));
CREATE INDEX idx_customer_main       ON customer (main_account_id);


-- =====================================================================
-- 3. VIEWS
-- =====================================================================

-- Home screen: open orders due within the next 7 days (overdue ones
-- included), soonest first. A family member's order shows the main
-- account's phone, since that is the number to call.
CREATE VIEW vw_upcoming_orders AS
SELECT o.order_id,
       o.customer_id,
       c.name                        AS customer_name,
       COALESCE(c.phone, m.phone)    AS phone,
       o.order_type,
       o.order_date,
       o.delivery_date,
       o.delivery_date - CURRENT_DATE AS days_left,
       o.number_of_garments,
       o.total_price,
       o.status,
       o.payment_status
FROM   orders o
JOIN   customer c      ON c.customer_id = o.customer_id
LEFT   JOIN customer m ON m.customer_id = c.main_account_id
WHERE  o.status NOT IN ('delivered', 'cancelled')
  AND  o.delivery_date <= CURRENT_DATE + 7
ORDER  BY o.delivery_date, o.order_id;

-- Customer profile: the most recent value of each measurement.
CREATE VIEW vw_latest_measurements AS
SELECT DISTINCT ON (m.customer_id, m.garment_measurement_id)
       m.customer_id,
       gm.garment_type_id,
       gt.type_name,
       m.garment_measurement_id,
       gm.measurement_name,
       m.value,
       m.unit,
       m.date_recorded,
       m.measurement_id
FROM   measurement m
JOIN   garment_measurement gm ON gm.garment_measurement_id = m.garment_measurement_id
JOIN   garment_type gt        ON gt.garment_type_id = gm.garment_type_id
ORDER  BY m.customer_id, m.garment_measurement_id, m.date_recorded DESC, m.measurement_id DESC;

-- Order detail: each garment with its type, fabric, worker and chosen
-- options in one row.
CREATE VIEW vw_garment_details AS
SELECT g.garment_id,
       f.order_id,
       g.garment_type_id,
       gt.type_name,
       g.fabric_id,
       f.fabric_type,
       f.color,
       g.worker_id,
       w.name AS worker_name,
       w.role AS worker_role,
       g.status,
       g.notes,
       COALESCE((SELECT string_agg(co.category || ': ' || co.option_name, ', ' ORDER BY co.category)
                 FROM   garment_customization gc
                 JOIN   customization_option co ON co.option_id = gc.option_id
                 WHERE  gc.garment_id = g.garment_id), '') AS options
FROM   garment g
JOIN   garment_type gt ON gt.garment_type_id = g.garment_type_id
JOIN   fabric f        ON f.fabric_id = g.fabric_id
LEFT   JOIN worker w   ON w.worker_id = g.worker_id;


-- =====================================================================
-- 4. TRIGGER FUNCTIONS AND TRIGGERS (BUSINESS RULES)
--    Errors are raised with plain-language messages; the API passes
--    them straight to the screen.
-- =====================================================================

-- Rules on customer accounts: sub accounts go one level deep only.
--   * a family member must be linked to a main account, not to another
--     family member
--   * a customer who has family members can't become a family member
CREATE FUNCTION fn_customer_rules()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_main_of_main INT;
BEGIN
    IF NEW.main_account_id IS NOT NULL THEN
        SELECT main_account_id INTO v_main_of_main
        FROM   customer WHERE customer_id = NEW.main_account_id;
        IF v_main_of_main IS NOT NULL THEN
            RAISE EXCEPTION 'Customer % is a family member, not a main account. Add the new person to the family''s main account instead.',
                NEW.main_account_id;
        END IF;

        IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM customer WHERE main_account_id = NEW.customer_id) THEN
            RAISE EXCEPTION 'Customer % has family members, so it can''t become a family member itself.', NEW.customer_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_customer_rules
BEFORE INSERT OR UPDATE OF main_account_id ON customer
FOR EACH ROW EXECUTE FUNCTION fn_customer_rules();


-- Works out what an open order's status should be from its garments:
--   all garments completed           -> ready
--   any garment stitching/completed  -> stitching
--   any garment cutting              -> cutting
--   otherwise                        -> booked
CREATE FUNCTION fn_derive_order_status(p_order_id INT)
RETURNS TEXT
LANGUAGE sql STABLE AS $$
    SELECT CASE
             WHEN count(*) = 0                                   THEN 'booked'
             WHEN bool_and(g.status = 'completed')               THEN 'ready'
             WHEN bool_or(g.status IN ('stitching', 'completed')) THEN 'stitching'
             WHEN bool_or(g.status = 'cutting')                  THEN 'cutting'
             ELSE 'booked'
           END
    FROM   garment g
    JOIN   fabric f ON f.fabric_id = g.fabric_id
    WHERE  f.order_id = p_order_id;
$$;

-- Rules on orders:
--   * a new order always starts as 'booked' with 0 garments
--   * an alteration must be of a delivered order of the same customer
--   * delivered and cancelled orders can no longer be changed
--   * an order can't be cancelled once cutting has started
--   * an order can only be delivered when it is ready AND paid
--     (all garments are handed over together, never part of an order)
--   * 'ready' and the in-progress statuses follow the garments: an order
--     is only ready when every garment is completed
--   * number_of_garments is always recounted, never typed in
CREATE FUNCTION fn_orders_rules()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_original  orders%ROWTYPE;
    v_expected  TEXT;
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.status := 'booked';
        NEW.number_of_garments := 0;

        IF NEW.order_type = 'alteration' THEN
            SELECT * INTO v_original FROM orders WHERE order_id = NEW.original_order_id;
            IF FOUND AND v_original.customer_id <> NEW.customer_id THEN
                RAISE EXCEPTION 'Order % belongs to a different customer, so it can''t be altered for this one.',
                    NEW.original_order_id;
            END IF;
            IF FOUND AND v_original.status <> 'delivered' THEN
                RAISE EXCEPTION 'Only delivered orders can be altered. Order % is still %.',
                    NEW.original_order_id, v_original.status;
            END IF;
        END IF;
        RETURN NEW;
    END IF;

    -- UPDATE
    IF OLD.status IN ('delivered', 'cancelled') THEN
        RAISE EXCEPTION 'Order % is %, so it can no longer be changed.', OLD.order_id, OLD.status;
    END IF;

    IF NEW.customer_id <> OLD.customer_id
       OR NEW.order_type <> OLD.order_type
       OR NEW.original_order_id IS DISTINCT FROM OLD.original_order_id THEN
        RAISE EXCEPTION 'The customer and order type can''t be changed after an order is booked.';
    END IF;

    NEW.number_of_garments := (SELECT count(*)
                               FROM   garment g
                               JOIN   fabric f ON f.fabric_id = g.fabric_id
                               WHERE  f.order_id = NEW.order_id);

    IF NEW.status <> OLD.status THEN
        IF NEW.status = 'cancelled' THEN
            IF OLD.status <> 'booked' THEN
                RAISE EXCEPTION 'Order % can''t be cancelled because cutting has already started.', OLD.order_id;
            END IF;

        ELSIF NEW.status = 'delivered' THEN
            IF OLD.status <> 'ready' THEN
                RAISE EXCEPTION 'Order % can''t be delivered until every garment is completed.', OLD.order_id;
            END IF;
            IF NEW.payment_status <> 'paid' THEN
                RAISE EXCEPTION 'Order % can''t be delivered until the payment is marked as paid.', OLD.order_id;
            END IF;

        ELSE
            v_expected := fn_derive_order_status(NEW.order_id);
            IF NEW.status <> v_expected THEN
                RAISE EXCEPTION 'Order % follows its garments and is currently %. Update the garment statuses instead.',
                    NEW.order_id, v_expected;
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_orders_rules
BEFORE INSERT OR UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION fn_orders_rules();


-- Rules on fabrics:
--   * a fabric belongs to one order and can't be moved to another one
--     (its garments would move with it, and both orders' garment counts
--     and statuses would be wrong)
--   * fabrics of a delivered or cancelled order can't be added, changed
--     or removed
CREATE FUNCTION fn_fabric_rules()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_order_id      INT;
    v_order_status  TEXT;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.order_id <> OLD.order_id THEN
        RAISE EXCEPTION 'Fabric % belongs to order % and can''t be moved to another order.',
            OLD.fabric_id, OLD.order_id;
    END IF;

    IF TG_OP = 'DELETE' THEN
        v_order_id := OLD.order_id;
    ELSE
        v_order_id := NEW.order_id;
    END IF;

    SELECT status INTO v_order_status FROM orders WHERE order_id = v_order_id;
    IF v_order_status IN ('delivered', 'cancelled') THEN
        RAISE EXCEPTION 'Order % is %, so its fabrics can no longer be changed.', v_order_id, v_order_status;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_fabric_rules
BEFORE INSERT OR UPDATE OR DELETE ON fabric
FOR EACH ROW EXECUTE FUNCTION fn_fabric_rules();


-- Rules on garments when they are added or changed. A garment's order is
-- the order of its fabric.
--   * garments of a delivered or cancelled order can't be changed
--   * a garment can't move to another order (it may switch to another
--     fabric of the same order) or change its type
--   * a worker marked unavailable can't be given new work
--   * work can't start (status leaves 'not_started') without a worker
CREATE FUNCTION fn_garment_rules()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_order_id      INT;
    v_old_order_id  INT;
    v_order_status  TEXT;
    v_available     BOOLEAN;
BEGIN
    SELECT f.order_id, o.status INTO v_order_id, v_order_status
    FROM   fabric f JOIN orders o ON o.order_id = f.order_id
    WHERE  f.fabric_id = NEW.fabric_id;

    IF TG_OP = 'UPDATE' THEN
        IF NEW.fabric_id <> OLD.fabric_id THEN
            SELECT order_id INTO v_old_order_id FROM fabric WHERE fabric_id = OLD.fabric_id;
            IF v_order_id <> v_old_order_id THEN
                RAISE EXCEPTION 'Fabric % belongs to order %. A garment can only use fabric from its own order.',
                    NEW.fabric_id, v_order_id;
            END IF;
        END IF;
        IF NEW.garment_type_id <> OLD.garment_type_id THEN
            RAISE EXCEPTION 'A garment''s type can''t be changed. Remove it and add a new garment instead.';
        END IF;
    END IF;

    IF v_order_status IN ('delivered', 'cancelled') THEN
        RAISE EXCEPTION 'Order % is %, so its garments can no longer be changed.', v_order_id, v_order_status;
    END IF;

    IF NEW.worker_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.worker_id IS DISTINCT FROM OLD.worker_id) THEN
        SELECT available INTO v_available FROM worker WHERE worker_id = NEW.worker_id;
        IF v_available IS FALSE THEN
            RAISE EXCEPTION 'This worker is marked as unavailable and can''t be given new work.';
        END IF;
    END IF;

    IF NEW.status <> 'not_started' AND NEW.worker_id IS NULL THEN
        RAISE EXCEPTION 'Assign a worker to garment % before starting work on it.', NEW.garment_id;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_garment_rules
BEFORE INSERT OR UPDATE ON garment
FOR EACH ROW EXECUTE FUNCTION fn_garment_rules();


-- Rules on removing a garment from an order:
--   * only if work on it has not started
--   * not from a delivered or cancelled order
--   * not the last garment: an order has one or many garments
CREATE FUNCTION fn_garment_delete_rules()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_order_id     INT;
    v_order_status TEXT;
BEGIN
    SELECT f.order_id, o.status INTO v_order_id, v_order_status
    FROM   fabric f JOIN orders o ON o.order_id = f.order_id
    WHERE  f.fabric_id = OLD.fabric_id;

    IF v_order_status IN ('delivered', 'cancelled') THEN
        RAISE EXCEPTION 'Order % is %, so its garments can no longer be removed.', v_order_id, v_order_status;
    END IF;

    IF OLD.status <> 'not_started' THEN
        RAISE EXCEPTION 'Garment % can''t be removed because work on it has already started.', OLD.garment_id;
    END IF;

    IF NOT EXISTS (SELECT 1
                   FROM   garment g JOIN fabric f ON f.fabric_id = g.fabric_id
                   WHERE  f.order_id = v_order_id AND g.garment_id <> OLD.garment_id) THEN
        RAISE EXCEPTION 'An order needs at least one garment. Cancel order % instead.', v_order_id;
    END IF;

    RETURN OLD;
END;
$$;

CREATE TRIGGER trg_garment_delete_rules
BEFORE DELETE ON garment
FOR EACH ROW EXECUTE FUNCTION fn_garment_delete_rules();


-- Relationship rule: every fabric is used by at least one garment.
-- Checked when the change is saved (DEFERRABLE INITIALLY DEFERRED), not
-- after each statement, so that within one transaction:
--   * a new fabric can be added first and its garments right after
--     (sp_create_order does this)
--   * a fabric's last garment can be removed together with the fabric
-- It runs after a fabric is added, and after a garment is removed or
-- moved to another fabric. A fabric that no longer exists is fine.
CREATE FUNCTION fn_fabric_has_garment()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_fabric_id INT;
BEGIN
    IF TG_TABLE_NAME = 'fabric' THEN
        v_fabric_id := NEW.fabric_id;
    ELSE
        v_fabric_id := OLD.fabric_id;
    END IF;

    IF EXISTS (SELECT 1 FROM fabric WHERE fabric_id = v_fabric_id)
       AND NOT EXISTS (SELECT 1 FROM garment WHERE fabric_id = v_fabric_id) THEN
        RAISE EXCEPTION 'Fabric % isn''t used by any garment. Add a garment made from it, or remove the fabric.',
            v_fabric_id;
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER trg_fabric_has_garment
AFTER INSERT ON fabric
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION fn_fabric_has_garment();

CREATE CONSTRAINT TRIGGER trg_garment_leaves_fabric
AFTER DELETE OR UPDATE OF fabric_id ON garment
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION fn_fabric_has_garment();


-- After a garment is added, removed or changes status, bring its order
-- up to date: recount the garments and move the order to the status its
-- garments imply. This is how an order becomes 'ready' automatically
-- once every garment is completed.
CREATE FUNCTION fn_garment_sync_order()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_order_id INT;
BEGIN
    IF TG_OP = 'DELETE' THEN
        SELECT order_id INTO v_order_id FROM fabric WHERE fabric_id = OLD.fabric_id;
    ELSE
        SELECT order_id INTO v_order_id FROM fabric WHERE fabric_id = NEW.fabric_id;
    END IF;

    UPDATE orders
    SET    status = fn_derive_order_status(v_order_id)
    WHERE  order_id = v_order_id
      AND  status NOT IN ('delivered', 'cancelled');

    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_garment_sync_order
AFTER INSERT OR DELETE OR UPDATE OF status ON garment
FOR EACH ROW EXECUTE FUNCTION fn_garment_sync_order();


-- Rules on the options chosen for a garment:
--   * options of a delivered or cancelled order's garments can't be
--     added, changed or removed
--   * the option must be offered for the garment's type
--   * only one option per category (a collar is Band or Shirt, not both);
--     swapping a chosen option for another of the same category is allowed
CREATE FUNCTION fn_customization_rules()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_order_id      INT;
    v_order_status  TEXT;
    v_garment_type  INT;
    v_option_type   INT;
    v_category      TEXT;
BEGIN
    -- the garment the choice is taken from (when it is changed or removed)
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        SELECT f.order_id, o.status INTO v_order_id, v_order_status
        FROM   garment g
        JOIN   fabric f ON f.fabric_id = g.fabric_id
        JOIN   orders o ON o.order_id = f.order_id
        WHERE  g.garment_id = OLD.garment_id;

        IF v_order_status IN ('delivered', 'cancelled') THEN
            RAISE EXCEPTION 'Order % is %, so its garments'' options can no longer be changed.',
                v_order_id, v_order_status;
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    -- the garment the choice is given to
    SELECT f.order_id, o.status, g.garment_type_id INTO v_order_id, v_order_status, v_garment_type
    FROM   garment g
    JOIN   fabric f ON f.fabric_id = g.fabric_id
    JOIN   orders o ON o.order_id = f.order_id
    WHERE  g.garment_id = NEW.garment_id;

    IF v_order_status IN ('delivered', 'cancelled') THEN
        RAISE EXCEPTION 'Order % is %, so its garments'' options can no longer be changed.',
            v_order_id, v_order_status;
    END IF;

    SELECT garment_type_id, category INTO v_option_type, v_category
    FROM   customization_option WHERE option_id = NEW.option_id;

    IF v_option_type <> v_garment_type THEN
        RAISE EXCEPTION 'Option % is not offered for this type of garment.', NEW.option_id;
    END IF;

    -- another option of the same category, not counting the row being changed
    IF EXISTS (SELECT 1
               FROM   garment_customization gc
               JOIN   customization_option co ON co.option_id = gc.option_id
               WHERE  gc.garment_id = NEW.garment_id
                 AND  co.category = v_category
                 AND  gc.option_id <> NEW.option_id
                 AND  NOT (TG_OP = 'UPDATE'
                           AND gc.garment_id = OLD.garment_id
                           AND gc.option_id  = OLD.option_id)) THEN
        RAISE EXCEPTION 'Garment % already has a % option. Choose only one option per category.',
            NEW.garment_id, v_category;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_customization_rules
BEFORE INSERT OR UPDATE OR DELETE ON garment_customization
FOR EACH ROW EXECUTE FUNCTION fn_customization_rules();


-- =====================================================================
-- 5. STORED PROCEDURES
-- =====================================================================

-- Creates a complete order in one go: the order, its fabrics, its
-- garments and each garment's chosen options. If anything is missing or
-- breaks a rule, nothing is saved (business rule: an order is not added
-- until all necessary details are entered).
--
-- p_fabrics  : [{"fabric_type": "Lawn", "color": "White"}, ...]
-- p_garments : [{"garment_type_id": 1, "fabric_index": 0,
--                "worker_id": null, "notes": "...", "option_ids": [1, 4]}, ...]
--              fabric_index is the position of the garment's fabric in
--              p_fabrics, counting from 0.
--
-- Example:
--   CALL sp_create_order(1, 'new', NULL, CURRENT_DATE, CURRENT_DATE + 10, 5000, 'advance',
--        '[{"fabric_type":"Lawn","color":"White"}]',
--        '[{"garment_type_id":1,"fabric_index":0,"option_ids":[1,4]}]', NULL);
CREATE PROCEDURE sp_create_order(
    p_customer_id        INT,
    p_order_type         VARCHAR,
    p_original_order_id  INT,
    p_order_date         DATE,
    p_delivery_date      DATE,
    p_total_price        NUMERIC,
    p_payment_status     VARCHAR,
    p_fabrics            JSONB,
    p_garments           JSONB,
    INOUT p_order_id     INT DEFAULT NULL
)
LANGUAGE plpgsql AS $$
DECLARE
    v_fabric_ids  INT[] := '{}';
    v_item        JSONB;
    v_new_id      INT;
    v_index       INT;
BEGIN
    IF p_fabrics IS NULL OR jsonb_typeof(p_fabrics) <> 'array' OR jsonb_array_length(p_fabrics) = 0 THEN
        RAISE EXCEPTION 'Add at least one fabric to the order.';
    END IF;
    IF p_garments IS NULL OR jsonb_typeof(p_garments) <> 'array' OR jsonb_array_length(p_garments) = 0 THEN
        RAISE EXCEPTION 'Add at least one garment to the order.';
    END IF;
    IF p_delivery_date IS NULL THEN
        RAISE EXCEPTION 'Choose a delivery date.';
    END IF;

    INSERT INTO orders (customer_id, order_type, original_order_id, order_date,
                        delivery_date, total_price, payment_status)
    VALUES (p_customer_id,
            COALESCE(p_order_type, 'new'),
            p_original_order_id,
            COALESCE(p_order_date, CURRENT_DATE),
            p_delivery_date,
            COALESCE(p_total_price, 0),
            COALESCE(p_payment_status, 'unpaid'))
    RETURNING order_id INTO p_order_id;

    -- Fabrics, remembering each new id in the order they were given
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_fabrics) LOOP
        IF NULLIF(btrim(v_item ->> 'fabric_type'), '') IS NULL
           OR NULLIF(btrim(v_item ->> 'color'), '') IS NULL THEN
            RAISE EXCEPTION 'Each fabric needs a type and a colour.';
        END IF;

        INSERT INTO fabric (order_id, fabric_type, color)
        VALUES (p_order_id, btrim(v_item ->> 'fabric_type'), btrim(v_item ->> 'color'))
        RETURNING fabric_id INTO v_new_id;

        v_fabric_ids := v_fabric_ids || v_new_id;
    END LOOP;

    -- Garments and their options
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_garments) LOOP
        IF (v_item ->> 'garment_type_id') IS NULL THEN
            RAISE EXCEPTION 'Each garment needs a garment type.';
        END IF;

        v_index := (v_item ->> 'fabric_index')::INT;
        IF v_index IS NULL OR v_index < 0 OR v_index >= array_length(v_fabric_ids, 1) THEN
            RAISE EXCEPTION 'Each garment must use one of the fabrics added to this order.';
        END IF;

        INSERT INTO garment (fabric_id, garment_type_id, worker_id, notes)
        VALUES (v_fabric_ids[v_index + 1],
                (v_item ->> 'garment_type_id')::INT,
                (v_item ->> 'worker_id')::INT,
                NULLIF(btrim(v_item ->> 'notes'), ''))
        RETURNING garment_id INTO v_new_id;

        INSERT INTO garment_customization (garment_id, option_id)
        SELECT v_new_id, t.opt::INT
        FROM   jsonb_array_elements_text(COALESCE(v_item -> 'option_ids', '[]'::JSONB)) AS t(opt);
    END LOOP;

    -- Relationship rule: every fabric is used by at least one garment
    IF EXISTS (SELECT 1 FROM fabric f
               WHERE  f.order_id = p_order_id
                 AND  NOT EXISTS (SELECT 1 FROM garment g WHERE g.fabric_id = f.fabric_id)) THEN
        RAISE EXCEPTION 'Every fabric added to the order must be used by at least one garment.';
    END IF;
END;
$$;


-- Records a set of measurements for a customer, dated today. Values
-- left blank are skipped, so the tailor can fill fields in any order and
-- leave out the ones that haven't changed. Returns how many were saved.
--
-- p_values : [{"garment_measurement_id": 3, "value": 42, "unit": "in"}, ...]
CREATE PROCEDURE sp_record_measurements(
    p_customer_id  INT,
    p_values       JSONB,
    INOUT p_saved  INT DEFAULT 0
)
LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM customer WHERE customer_id = p_customer_id) THEN
        RAISE EXCEPTION 'Customer % does not exist.', p_customer_id;
    END IF;
    IF p_values IS NULL OR jsonb_typeof(p_values) <> 'array' THEN
        RAISE EXCEPTION 'Send the measurements as a list.';
    END IF;

    INSERT INTO measurement (customer_id, garment_measurement_id, value, unit)
    SELECT p_customer_id,
           (t.v ->> 'garment_measurement_id')::INT,
           (t.v ->> 'value')::NUMERIC,
           COALESCE(NULLIF(t.v ->> 'unit', ''), 'in')
    FROM   jsonb_array_elements(p_values) AS t(v)
    WHERE  NULLIF(btrim(t.v ->> 'value'), '') IS NOT NULL;

    GET DIAGNOSTICS p_saved = ROW_COUNT;

    IF p_saved = 0 THEN
        RAISE EXCEPTION 'Enter at least one measurement before saving.';
    END IF;
END;
$$;


-- =====================================================================
-- 6. SAMPLE DATA
--    Dates are relative to the day the script is run, so the upcoming
--    deliveries list always has something in it.
-- =====================================================================

-- Garment types, their measurements and their design options ----------
INSERT INTO garment_type (type_name) VALUES
    ('Shalwar Kameez'), ('Kurta'), ('Waistcoat'), ('Trouser'), ('Sherwani');

INSERT INTO garment_measurement (garment_type_id, measurement_name)
SELECT gt.garment_type_id, m.name
FROM   garment_type gt
JOIN  (VALUES
        ('Shalwar Kameez', 'Kameez length', 1), ('Shalwar Kameez', 'Chest', 2),
        ('Shalwar Kameez', 'Waist', 3),         ('Shalwar Kameez', 'Hip', 4),
        ('Shalwar Kameez', 'Shoulder', 5),      ('Shalwar Kameez', 'Sleeve', 6),
        ('Shalwar Kameez', 'Collar', 7),        ('Shalwar Kameez', 'Daman', 8),
        ('Shalwar Kameez', 'Shalwar length', 9),('Shalwar Kameez', 'Pancha', 10),
        ('Kurta', 'Length', 1),   ('Kurta', 'Chest', 2),   ('Kurta', 'Shoulder', 3),
        ('Kurta', 'Sleeve', 4),   ('Kurta', 'Collar', 5),
        ('Waistcoat', 'Length', 1), ('Waistcoat', 'Chest', 2),
        ('Waistcoat', 'Waist', 3),  ('Waistcoat', 'Shoulder', 4),
        ('Trouser', 'Length', 1), ('Trouser', 'Waist', 2), ('Trouser', 'Hip', 3),
        ('Trouser', 'Thigh', 4),  ('Trouser', 'Bottom', 5),
        ('Sherwani', 'Length', 1), ('Sherwani', 'Chest', 2), ('Sherwani', 'Waist', 3),
        ('Sherwani', 'Shoulder', 4), ('Sherwani', 'Sleeve', 5), ('Sherwani', 'Collar', 6)
      ) AS m(type_name, name, pos) ON m.type_name = gt.type_name
ORDER  BY gt.garment_type_id, m.pos;

INSERT INTO customization_option (garment_type_id, category, option_name)
SELECT gt.garment_type_id, o.category, o.option_name
FROM   garment_type gt
JOIN  (VALUES
        ('Shalwar Kameez', 'Collar', 'Band'),    ('Shalwar Kameez', 'Collar', 'Shirt'),
        ('Shalwar Kameez', 'Collar', 'None'),    ('Shalwar Kameez', 'Cuff', 'Round'),
        ('Shalwar Kameez', 'Cuff', 'Square'),    ('Shalwar Kameez', 'Cuff', 'Plain'),
        ('Shalwar Kameez', 'Pockets', 'Side'),   ('Shalwar Kameez', 'Pockets', 'Front'),
        ('Shalwar Kameez', 'Pockets', 'None'),   ('Shalwar Kameez', 'Daman', 'Round'),
        ('Shalwar Kameez', 'Daman', 'Straight'),
        ('Kurta', 'Collar', 'Band'),     ('Kurta', 'Collar', 'Round neck'),
        ('Kurta', 'Placket', 'Hidden'),  ('Kurta', 'Placket', 'Buttoned'),
        ('Kurta', 'Daman', 'Round'),     ('Kurta', 'Daman', 'Straight'),
        ('Waistcoat', 'Neck', 'V-neck'), ('Waistcoat', 'Neck', 'Round'),
        ('Waistcoat', 'Pockets', 'Two'), ('Waistcoat', 'Pockets', 'Three'),
        ('Waistcoat', 'Buttons', '5'),   ('Waistcoat', 'Buttons', '6'),
        ('Trouser', 'Fit', 'Straight'),  ('Trouser', 'Fit', 'Slim'),
        ('Trouser', 'Pleats', 'None'),   ('Trouser', 'Pleats', 'Single'),
        ('Trouser', 'Pockets', 'Side'),  ('Trouser', 'Pockets', 'Slant'),
        ('Sherwani', 'Collar', 'Band'),  ('Sherwani', 'Collar', 'Prince'),
        ('Sherwani', 'Embroidery', 'None'), ('Sherwani', 'Embroidery', 'Collar only'),
        ('Sherwani', 'Embroidery', 'Full'),
        ('Sherwani', 'Buttons', 'Fabric-covered'), ('Sherwani', 'Buttons', 'Metal')
      ) AS o(type_name, category, option_name) ON o.type_name = gt.type_name
ORDER  BY gt.garment_type_id;

-- Customers and workers -----------------------------------------------
-- Every name is invented, and every phone number is an obvious dummy
-- (0300-00001xx for customers, 0300-00002xx for workers).
INSERT INTO customer (name, phone, address, date_registered) VALUES
    ('Bilal Ahmed',   '03000000101', 'House 12, Street 4, DHA Phase 5, Karachi',       CURRENT_DATE - 640),
    ('Bilal Ahmad',   '03000000102', 'Flat 3B, Block 13-D, Gulshan-e-Iqbal, Karachi',  CURRENT_DATE - 40),
    ('Saad Mirza',    '03000000103', 'House 88, Block 2, PECHS, Karachi',             CURRENT_DATE - 330),
    ('Usman Tariq',   '03000000104', 'House B-17, Block H, North Nazimabad, Karachi',  CURRENT_DATE - 120),
    ('Haris Qureshi', '03000000105', 'Flat 501, Block 4, Clifton, Karachi',           CURRENT_DATE - 75),
    ('Kamran Shah',   '03000000106', 'House 9, Bahadurabad, Karachi',                 CURRENT_DATE - 400),
    ('Adeel Khan',    '03000000107', 'House 230, Block 7, Gulistan-e-Jauhar, Karachi', CURRENT_DATE - 210),
    ('Faisal Iqbal',  '03000000108', 'Shop 14, Zaibunnisa Street, Saddar, Karachi',   CURRENT_DATE - 20);

-- Bilal Ahmed's two sons share his phone and address, so they are sub
-- accounts of his main account (decision D11). Each has his own
-- measurements and orders.
INSERT INTO customer (main_account_id, name, date_registered)
SELECT customer_id, s.name, CURRENT_DATE - 25
FROM   customer, (VALUES ('Zain Ahmed'), ('Owais Ahmed')) AS s(name)
WHERE  phone = '03000000101';

-- Nadeem starts as available so he can appear on an old order; he is
-- marked unavailable at the end of the sample data.
INSERT INTO worker (name, phone, role, available) VALUES
    ('Rashid', '03000000201', 'stitcher',    TRUE),
    ('Imran',  '03000000202', 'cutter',      TRUE),
    ('Nadeem', '03000000203', 'embroiderer', TRUE),
    ('Zubair', '03000000204', 'stitcher',    TRUE),
    ('Akram',  '03000000205', 'finisher',    TRUE);

-- Small helpers used only while loading sample data. They live in the
-- session's temporary schema and disappear when the session ends.
-- cust() finds a main account by phone, or any customer by name.
CREATE FUNCTION pg_temp.cust(p_key TEXT) RETURNS INT LANGUAGE sql AS
    $$ SELECT customer_id FROM customer WHERE p_key IN (phone, name) $$;
CREATE FUNCTION pg_temp.wkr(p_name TEXT) RETURNS INT LANGUAGE sql AS
    $$ SELECT worker_id FROM worker WHERE name = p_name $$;
CREATE FUNCTION pg_temp.gtype(p_name TEXT) RETURNS INT LANGUAGE sql AS
    $$ SELECT garment_type_id FROM garment_type WHERE type_name = p_name $$;
CREATE FUNCTION pg_temp.fab(p_type TEXT, p_color TEXT) RETURNS JSONB LANGUAGE sql AS
    $$ SELECT jsonb_build_object('fabric_type', p_type, 'color', p_color) $$;
-- opts('Kurta', 'Collar:Band', 'Daman:Round') -> [option ids]
CREATE FUNCTION pg_temp.opts(p_type TEXT, VARIADIC p_choices TEXT[]) RETURNS JSONB LANGUAGE sql AS
    $$ SELECT COALESCE(jsonb_agg(co.option_id ORDER BY co.option_id), '[]'::JSONB)
       FROM   customization_option co
       WHERE  co.garment_type_id = pg_temp.gtype(p_type)
         AND  co.category || ':' || co.option_name = ANY (p_choices) $$;
CREATE FUNCTION pg_temp.gar(p_type TEXT, p_fabric INT, p_notes TEXT, VARIADIC p_choices TEXT[]) RETURNS JSONB LANGUAGE sql AS
    $$ SELECT jsonb_build_object('garment_type_id', pg_temp.gtype(p_type),
                                 'fabric_index',    p_fabric,
                                 'notes',           p_notes,
                                 'option_ids',      pg_temp.opts(p_type, VARIADIC p_choices)) $$;
-- the order a fabric (and so its garments) belongs to
CREATE FUNCTION pg_temp.order_of(p_fabric INT) RETURNS INT LANGUAGE sql AS
    $$ SELECT order_id FROM fabric WHERE fabric_id = p_fabric $$;
-- n-th garment (1, 2, ...) of an order
CREATE FUNCTION pg_temp.nth(p_order INT, p_n INT) RETURNS INT LANGUAGE sql AS
    $$ SELECT garment_id FROM garment WHERE pg_temp.order_of(fabric_id) = p_order ORDER BY garment_id OFFSET p_n - 1 LIMIT 1 $$;
-- measure('03000000101' or 'Zain Ahmed', 'Kurta', date, 'Chest=42', 'Collar=39=cm')
CREATE FUNCTION pg_temp.measure(p_customer TEXT, p_type TEXT, p_date DATE, VARIADIC p_pairs TEXT[]) RETURNS VOID LANGUAGE sql AS
    $$ INSERT INTO measurement (customer_id, garment_measurement_id, value, unit, date_recorded)
       SELECT pg_temp.cust(p_customer),
              gm.garment_measurement_id,
              split_part(p.pair, '=', 2)::NUMERIC,
              COALESCE(NULLIF(split_part(p.pair, '=', 3), ''), 'in'),
              p_date
       FROM   unnest(p_pairs) AS p(pair)
       JOIN   garment_measurement gm
              ON  gm.garment_type_id = pg_temp.gtype(p_type)
              AND gm.measurement_name = split_part(p.pair, '=', 1) $$;

-- Measurements --------------------------------------------------------
DO $$
BEGIN
    PERFORM pg_temp.measure('03000000101', 'Shalwar Kameez', CURRENT_DATE - 30,
               'Kameez length=40', 'Chest=41', 'Waist=36', 'Hip=40', 'Shoulder=18.5', 'Sleeve=24',
               'Collar=39=cm', 'Daman=22', 'Shalwar length=39', 'Pancha=7.5');
    -- Bilal's chest was measured again last week: the older value stays as history
    PERFORM pg_temp.measure('03000000101', 'Shalwar Kameez', CURRENT_DATE - 6, 'Chest=42');
    PERFORM pg_temp.measure('03000000101', 'Waistcoat', CURRENT_DATE - 30,
               'Length=27', 'Chest=42', 'Waist=37', 'Shoulder=18');
    -- Bilal's sons (sub accounts): their own measurements, on his phone
    PERFORM pg_temp.measure('Zain Ahmed', 'Shalwar Kameez', CURRENT_DATE - 25,
               'Kameez length=39', 'Chest=37', 'Waist=31', 'Hip=37', 'Shoulder=17', 'Sleeve=23',
               'Collar=15', 'Daman=21', 'Shalwar length=38', 'Pancha=7');
    PERFORM pg_temp.measure('Owais Ahmed', 'Kurta', CURRENT_DATE - 25,
               'Length=36', 'Chest=33', 'Shoulder=15', 'Sleeve=21', 'Collar=34=cm');
    PERFORM pg_temp.measure('03000000102', 'Shalwar Kameez', CURRENT_DATE - 1,
               'Kameez length=41', 'Chest=40', 'Waist=34', 'Shoulder=18', 'Sleeve=23.5',
               'Collar=15.5', 'Shalwar length=40', 'Pancha=8');
    PERFORM pg_temp.measure('03000000103', 'Shalwar Kameez', CURRENT_DATE - 10,
               'Kameez length=42', 'Chest=39', 'Waist=33', 'Hip=39', 'Shoulder=17.5', 'Sleeve=23.5',
               'Collar=38=cm', 'Daman=21', 'Shalwar length=39', 'Pancha=7.5');
    PERFORM pg_temp.measure('03000000103', 'Kurta', CURRENT_DATE - 10,
               'Length=41', 'Chest=39', 'Shoulder=17.5', 'Sleeve=23.5', 'Collar=38=cm');
    PERFORM pg_temp.measure('03000000104', 'Trouser', CURRENT_DATE - 5,
               'Length=40', 'Waist=34', 'Hip=40', 'Thigh=24', 'Bottom=15');
    PERFORM pg_temp.measure('03000000105', 'Shalwar Kameez', CURRENT_DATE - 2,
               'Kameez length=43', 'Chest=40', 'Waist=35', 'Hip=40', 'Shoulder=18', 'Sleeve=24',
               'Shalwar length=40', 'Pancha=8');
    PERFORM pg_temp.measure('03000000105', 'Kurta', CURRENT_DATE - 2,
               'Length=42', 'Chest=40', 'Shoulder=18', 'Sleeve=24', 'Collar=39=cm');
    PERFORM pg_temp.measure('03000000105', 'Trouser', CURRENT_DATE - 2,
               'Length=40', 'Waist=35', 'Hip=40', 'Thigh=24', 'Bottom=15');
    PERFORM pg_temp.measure('03000000106', 'Sherwani', CURRENT_DATE - 60,
               'Length=44', 'Chest=44', 'Waist=39', 'Shoulder=19', 'Sleeve=25', 'Collar=41=cm');
    PERFORM pg_temp.measure('03000000107', 'Shalwar Kameez', CURRENT_DATE - 12,
               'Kameez length=42', 'Chest=38', 'Waist=32', 'Hip=38', 'Shoulder=17', 'Sleeve=23',
               'Shalwar length=39', 'Pancha=7.5');
    PERFORM pg_temp.measure('03000000107', 'Kurta', CURRENT_DATE - 12,
               'Length=41', 'Chest=38', 'Shoulder=17', 'Sleeve=23', 'Collar=37=cm');
    PERFORM pg_temp.measure('03000000107', 'Trouser', CURRENT_DATE - 12,
               'Length=39', 'Waist=32', 'Hip=38', 'Thigh=23', 'Bottom=14');
    PERFORM pg_temp.measure('03000000108', 'Kurta', CURRENT_DATE - 4,
               'Length=42', 'Chest=40', 'Shoulder=18', 'Sleeve=24', 'Collar=40=cm');
END;
$$;

-- Orders --------------------------------------------------------------
-- Every order goes through sp_create_order and then normal UPDATEs, so
-- the sample data passes through the same rules as the app.
DO $$
DECLARE
    d       DATE := CURRENT_DATE;
    o_bilal_old  INT;  o_saad    INT;  o_bilal_now INT;  o_usman  INT;
    o_haris      INT;  o_kamran  INT;  o_kamran_alt INT; o_adeel INT;
    o_faisal     INT;  o_bilal2  INT;  o_zain     INT;
BEGIN
    -- 1. Bilal Ahmed, a month ago: delivered and paid
    CALL sp_create_order(pg_temp.cust('03000000101'), 'new', NULL, d - 30, d - 16, 9000, 'advance',
         jsonb_build_array(pg_temp.fab('Wash & wear', 'White'), pg_temp.fab('Raw silk', 'Navy')),
         jsonb_build_array(
             pg_temp.gar('Shalwar Kameez', 0, NULL, 'Collar:Band', 'Cuff:Square', 'Pockets:Side', 'Daman:Round'),
             pg_temp.gar('Waistcoat',      1, NULL, 'Neck:V-neck', 'Pockets:Two', 'Buttons:5')),
         o_bilal_old);
    UPDATE garment SET worker_id = pg_temp.wkr('Rashid') WHERE pg_temp.order_of(fabric_id) = o_bilal_old;
    UPDATE garment SET status = 'completed'             WHERE pg_temp.order_of(fabric_id) = o_bilal_old;
    UPDATE orders  SET payment_status = 'paid', status = 'delivered' WHERE order_id = o_bilal_old;

    -- 2. Saad Mirza: all garments done, paid, due today -> ready for pickup
    CALL sp_create_order(pg_temp.cust('03000000103'), 'new', NULL, d - 10, d, 15500, 'advance',
         jsonb_build_array(pg_temp.fab('Lawn', 'Sky blue'), pg_temp.fab('Cotton', 'Off-white')),
         jsonb_build_array(
             pg_temp.gar('Shalwar Kameez', 0, 'Contrast piping on daman', 'Collar:Shirt', 'Cuff:Round', 'Daman:Straight'),
             pg_temp.gar('Shalwar Kameez', 1, NULL,            'Collar:Band', 'Cuff:Plain', 'Daman:Round'),
             pg_temp.gar('Kurta',          0, NULL,            'Collar:Round neck', 'Placket:Hidden', 'Daman:Round')),
         o_saad);
    UPDATE garment SET worker_id = pg_temp.wkr('Zubair'), status = 'completed' WHERE pg_temp.order_of(fabric_id) = o_saad;
    UPDATE orders  SET payment_status = 'paid' WHERE order_id = o_saad;

    -- 3. Bilal Ahmed, this week: kameez being stitched, waistcoat not started
    CALL sp_create_order(pg_temp.cust('03000000101'), 'new', NULL, d - 6, d + 8, 9500, 'advance',
         jsonb_build_array(pg_temp.fab('Wash & wear', 'White'), pg_temp.fab('Raw silk', 'Navy')),
         jsonb_build_array(
             pg_temp.gar('Shalwar Kameez', 0, 'Slightly loose fit at chest, double stitching on side seams',
                         'Collar:Band', 'Cuff:Square', 'Pockets:Side', 'Daman:Round'),
             pg_temp.gar('Waistcoat',      1, NULL, 'Neck:V-neck', 'Pockets:Three', 'Buttons:6')),
         o_bilal_now);
    UPDATE garment SET worker_id = pg_temp.wkr('Rashid'), status = 'stitching'
    WHERE  garment_id = pg_temp.nth(o_bilal_now, 1);

    -- 4. Usman Tariq: trouser being cut, unpaid
    CALL sp_create_order(pg_temp.cust('03000000104'), 'new', NULL, d - 5, d + 2, 3500, 'unpaid',
         jsonb_build_array(pg_temp.fab('Wool blend', 'Charcoal')),
         jsonb_build_array(pg_temp.gar('Trouser', 0, NULL, 'Fit:Slim', 'Pleats:None', 'Pockets:Slant')),
         o_usman);
    UPDATE garment SET worker_id = pg_temp.wkr('Imran'), status = 'cutting' WHERE pg_temp.order_of(fabric_id) = o_usman;

    -- 5. Haris Qureshi: four garments, nothing started yet -> booked
    CALL sp_create_order(pg_temp.cust('03000000105'), 'new', NULL, d - 2, d + 4, 18000, 'advance',
         jsonb_build_array(pg_temp.fab('Cotton', 'Beige'), pg_temp.fab('Linen', 'Olive')),
         jsonb_build_array(
             pg_temp.gar('Shalwar Kameez', 0, 'Thread embroidery on collar', 'Collar:None', 'Cuff:Round', 'Daman:Round'),
             pg_temp.gar('Shalwar Kameez', 1, NULL, 'Collar:Band', 'Cuff:Plain', 'Daman:Straight'),
             pg_temp.gar('Kurta',          0, NULL, 'Collar:Band', 'Placket:Buttoned', 'Daman:Straight'),
             pg_temp.gar('Trouser',        1, NULL, 'Fit:Straight', 'Pleats:None', 'Pockets:Side')),
         o_haris);

    -- 6. Kamran Shah: wedding sherwani two months ago (delivered) ...
    CALL sp_create_order(pg_temp.cust('03000000106'), 'new', NULL, d - 60, d - 45, 28000, 'advance',
         jsonb_build_array(pg_temp.fab('Jamawar', 'Ivory')),
         jsonb_build_array(pg_temp.gar('Sherwani', 0, NULL, 'Collar:Prince', 'Embroidery:Collar only', 'Buttons:Metal')),
         o_kamran);
    UPDATE garment SET worker_id = pg_temp.wkr('Nadeem') WHERE pg_temp.order_of(fabric_id) = o_kamran;
    UPDATE garment SET status = 'completed'             WHERE pg_temp.order_of(fabric_id) = o_kamran;
    UPDATE orders  SET payment_status = 'paid', status = 'delivered' WHERE order_id = o_kamran;

    -- ... and now an alteration of it (business rule: alterations are new orders)
    CALL sp_create_order(pg_temp.cust('03000000106'), 'alteration', o_kamran, d - 3, d + 1, 800, 'unpaid',
         jsonb_build_array(pg_temp.fab('Customer''s garment', 'Ivory')),
         jsonb_build_array(jsonb_build_object('garment_type_id', pg_temp.gtype('Sherwani'), 'fabric_index', 0,
                                              'notes', 'Take in waist by 1 inch, shorten sleeves by half an inch')),
         o_kamran_alt);
    UPDATE garment SET worker_id = pg_temp.wkr('Zubair'), status = 'stitching' WHERE pg_temp.order_of(fabric_id) = o_kamran_alt;

    -- 7. Adeel Khan: five garments at different stages, fully paid
    CALL sp_create_order(pg_temp.cust('03000000107'), 'new', NULL, d - 12, d + 5, 24000, 'paid',
         jsonb_build_array(pg_temp.fab('Lawn', 'Light blue'), pg_temp.fab('Wash & wear', 'Cream'), pg_temp.fab('Cotton', 'Black')),
         jsonb_build_array(
             pg_temp.gar('Shalwar Kameez', 0, NULL, 'Collar:Shirt', 'Cuff:Round', 'Daman:Round'),
             pg_temp.gar('Shalwar Kameez', 1, NULL, 'Collar:Band', 'Cuff:Round', 'Daman:Round'),
             pg_temp.gar('Kurta',          0, NULL, 'Collar:Band', 'Placket:Hidden', 'Daman:Round'),
             pg_temp.gar('Kurta',          1, NULL, 'Collar:Round neck', 'Placket:Hidden', 'Daman:Straight'),
             pg_temp.gar('Trouser',        2, NULL, 'Fit:Straight', 'Pleats:None', 'Pockets:Side')),
         o_adeel);
    UPDATE garment SET worker_id = pg_temp.wkr('Rashid'), status = 'completed' WHERE garment_id = pg_temp.nth(o_adeel, 1);
    UPDATE garment SET worker_id = pg_temp.wkr('Zubair'), status = 'completed' WHERE garment_id = pg_temp.nth(o_adeel, 2);
    UPDATE garment SET worker_id = pg_temp.wkr('Zubair'), status = 'stitching' WHERE garment_id = pg_temp.nth(o_adeel, 3);
    UPDATE garment SET worker_id = pg_temp.wkr('Imran'),  status = 'cutting'
    WHERE  garment_id IN (pg_temp.nth(o_adeel, 4), pg_temp.nth(o_adeel, 5));

    -- 8. Faisal Iqbal: booked, then cancelled before any cutting
    CALL sp_create_order(pg_temp.cust('03000000108'), 'new', NULL, d - 4, d + 12, 4000, 'advance',
         jsonb_build_array(pg_temp.fab('Khaddar', 'Brown')),
         jsonb_build_array(pg_temp.gar('Kurta', 0, NULL, 'Collar:Band', 'Placket:Buttoned', 'Daman:Straight')),
         o_faisal);
    UPDATE orders SET status = 'cancelled' WHERE order_id = o_faisal;

    -- 9. Bilal Ahmad (a different Bilal): booked yesterday
    CALL sp_create_order(pg_temp.cust('03000000102'), 'new', NULL, d - 1, d + 14, 6500, 'unpaid',
         jsonb_build_array(pg_temp.fab('Wash & wear', 'Grey')),
         jsonb_build_array(pg_temp.gar('Shalwar Kameez', 0, NULL, 'Collar:Shirt', 'Cuff:Square', 'Pockets:Front', 'Daman:Straight')),
         o_bilal2);

    -- 10. Zain Ahmed, Bilal Ahmed's son (a sub account): his own order, being
    --     stitched but past its delivery date -> overdue
    CALL sp_create_order(pg_temp.cust('Zain Ahmed'), 'new', NULL, d - 12, d - 1, 5500, 'advance',
         jsonb_build_array(pg_temp.fab('Cotton', 'Sky blue')),
         jsonb_build_array(pg_temp.gar('Shalwar Kameez', 0, 'School function, needs it urgently',
                                       'Collar:Band', 'Cuff:Plain', 'Pockets:Side', 'Daman:Round')),
         o_zain);
    UPDATE garment SET worker_id = pg_temp.wkr('Akram'), status = 'stitching' WHERE pg_temp.order_of(fabric_id) = o_zain;
END;
$$;

-- Nadeem is on leave now, so he can't be given new work
UPDATE worker SET available = FALSE WHERE name = 'Nadeem';

COMMIT;

-- Quick summary of what was loaded
SELECT 'customers' AS what, count(*) AS rows FROM customer
UNION ALL SELECT 'workers',              count(*) FROM worker
UNION ALL SELECT 'garment types',        count(*) FROM garment_type
UNION ALL SELECT 'measurement fields',   count(*) FROM garment_measurement
UNION ALL SELECT 'customization options',count(*) FROM customization_option
UNION ALL SELECT 'measurements',         count(*) FROM measurement
UNION ALL SELECT 'orders',               count(*) FROM orders
UNION ALL SELECT 'fabrics',              count(*) FROM fabric
UNION ALL SELECT 'garments',             count(*) FROM garment
UNION ALL SELECT 'chosen options',       count(*) FROM garment_customization;
