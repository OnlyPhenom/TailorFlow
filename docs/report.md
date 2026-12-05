# TailorFlow: Tailor Management System

**Project report draft.** CS 341 Database Systems, Fall 2026.

This draft follows the report format in the course brief (sections 1–8). Each section is written in its own card on the Trello board. A section that only has a "To be written" line hasn't been started yet. The final report must describe the system as it really is, so the text here is updated whenever the database or the app changes.

| Section | Card |
| --- | --- |
| 1. Title page | US-9.2 |
| 2. Business scenario and research | US-9.1, US-9.2 |
| 3. Business rules and use cases | US-9.2 |
| 4. Data modeling | US-9.3 |
| 5. Database design and implementation | US-9.4 |
| 6. Application design and flow | US-9.5 |
| 7. Screens and SQL queries | US-9.6 |
| 8. Team contributions | US-9.7 |

## 1. Title page

*To be written in US-9.2: course, project title, names and ERPs.*

## 2. Business scenario and research

*To be written in US-9.1 and US-9.2: the business scenario, what the interview with the tailor showed and how it shaped the system, and a comparison of at least two existing apps (features, strengths and limitations).*

## 3. Business rules and use cases

*To be written in US-9.2: the business rules and use cases, matching what was built.*

## 4. Data modeling

The data model has **8 entities** and **11 relationships**. Two of the relationships are many-to-many and carry data of their own (*Measurement* and *Garment customization*), so the database stores them in tables of their own: 8 entities become 10 tables. Section 4.4 explains this.

In the database, each entity is a table of the same name, except **Order**, whose table is `orders` (`ORDER` is a reserved word in SQL).

### 4.1 Entities and attributes

**PK** is the primary key, **FK** a foreign key and **UK** a unique value. Every primary key is a number the database assigns. Section 5 lists every constraint by name.

#### Customer (`customer`)

A person the shop makes clothes for. A customer is either a **main account**, which holds the family's phone number and address, or a **sub account**: a family member linked to one main account, who uses that account's phone and address. Each person has their own measurements and orders.

| Attribute | Type | Key | Notes |
| --- | --- | --- | --- |
| customer_id | INT | PK | |
| main_account_id | INT | FK → Customer | Set only for a sub account |
| name | VARCHAR(100) | | Required |
| phone | VARCHAR(11) | UK | 11 digits starting with 03. A main account must have one; a sub account has none |
| address | VARCHAR(255) | | A main account must have one; a sub account has none |
| date_registered | DATE | | Today by default |

#### Worker (`worker`)

Someone who works on garments.

| Attribute | Type | Key | Notes |
| --- | --- | --- | --- |
| worker_id | INT | PK | |
| name | VARCHAR(100) | | Required |
| phone | VARCHAR(11) | UK | Required, 11 digits starting with 03 |
| role | VARCHAR(20) | | `cutter`, `stitcher`, `embroiderer` or `finisher` |
| available | BOOLEAN | | True by default |

#### Garment type (`garment_type`)

A kind of garment the shop makes, such as Shalwar Kameez or Kurta.

| Attribute | Type | Key | Notes |
| --- | --- | --- | --- |
| garment_type_id | INT | PK | |
| type_name | VARCHAR(50) | UK | Unique regardless of capitals and outer spaces |

#### Garment measurement (`garment_measurement`)

One measurement a garment type needs, such as Chest or Sleeve for a Shalwar Kameez. These are the fields of the measurement form; the customer's values are stored in *Measurement* (section 4.2).

| Attribute | Type | Key | Notes |
| --- | --- | --- | --- |
| garment_measurement_id | INT | PK | |
| garment_type_id | INT | FK → Garment type | Required |
| measurement_name | VARCHAR(50) | | Unique within its garment type |

#### Customization option (`customization_option`)

A design choice a garment type offers, grouped by category: category Collar with options Band and Shirt, for example.

| Attribute | Type | Key | Notes |
| --- | --- | --- | --- |
| option_id | INT | PK | |
| garment_type_id | INT | FK → Garment type | Required |
| category | VARCHAR(50) | | Required |
| option_name | VARCHAR(50) | | Unique within its garment type and category |

#### Order (`orders`)

An order placed by one customer. An alteration is an order of its own that points back to the original order.

| Attribute | Type | Key | Notes |
| --- | --- | --- | --- |
| order_id | INT | PK | |
| customer_id | INT | FK → Customer | Required |
| original_order_id | INT | FK → Order | Set only for an alteration |
| order_type | VARCHAR(10) | | `new` or `alteration` |
| order_date | DATE | | Today by default |
| delivery_date | DATE | | On or after the order date |
| total_price | NUMERIC(10,2) | | Zero or more |
| number_of_garments | INT | | Derived: a trigger keeps it equal to the order's garment count |
| status | VARCHAR(10) | | `booked`, `cutting`, `stitching`, `ready`, `delivered` or `cancelled` |
| payment_status | VARCHAR(10) | | `unpaid`, `advance` or `paid` |

#### Fabric (`fabric`)

Cloth the customer brings for one order. Any garment of that order can be made from it.

| Attribute | Type | Key | Notes |
| --- | --- | --- | --- |
| fabric_id | INT | PK | |
| order_id | INT | FK → Order | Required, and can't change later |
| fabric_type | VARCHAR(50) | | Required, e.g. Lawn |
| color | VARCHAR(30) | | Required |

#### Garment (`garment`)

One piece of clothing, made from one fabric by at most one worker at a time. A garment has no order number of its own: it belongs to the order of its fabric.

| Attribute | Type | Key | Notes |
| --- | --- | --- | --- |
| garment_id | INT | PK | |
| fabric_id | INT | FK → Fabric | Required |
| garment_type_id | INT | FK → Garment type | Required |
| worker_id | INT | FK → Worker | Empty until a worker is assigned |
| status | VARCHAR(12) | | `not_started`, `cutting`, `stitching` or `completed` |
| notes | TEXT | | Optional |

### 4.2 Relationships

**Cardinality** is the most each side can have (one or many). **Participation** says whether each side must take part: *mandatory* (at least one) or *optional* (zero is allowed). Each line reads from the first entity named, then from the second.

| # | Relationship | Cardinality | Participation | Stored as |
| --- | --- | --- | --- | --- |
| R1 | A main account **has** family members (Customer to Customer) | 1 : N | A main account may have none: optional. A sub account belongs to exactly one main account: mandatory for sub accounts | `customer.main_account_id` |
| R2 | A customer **places** orders | 1 : N | A customer may have no orders yet: optional. Every order has exactly one customer: mandatory | `orders.customer_id` |
| R3 | An order **is altered by** alteration orders (Order to Order) | 1 : N | An order may have no alterations: optional. An alteration points to exactly one original order: mandatory for alterations | `orders.original_order_id` |
| R4 | An order **includes** fabrics | 1 : N | Every order has at least one fabric: mandatory. Every fabric belongs to exactly one order: mandatory | `fabric.order_id` |
| R5 | A fabric **is made into** garments | 1 : N | Every fabric is used by at least one garment: mandatory. Every garment is made from exactly one fabric: mandatory | `garment.fabric_id` |
| R6 | A garment type **classifies** garments | 1 : N | A type may have no garments yet: optional. Every garment has exactly one type: mandatory | `garment.garment_type_id` |
| R7 | A worker **works on** garments | 1 : N | A worker may have no garments: optional. A garment has no worker until one is assigned: optional | `garment.worker_id` |
| R8 | A garment type **needs** garment measurements | 1 : N | A type may have no measurements yet: optional. Every measurement field belongs to exactly one type: mandatory | `garment_measurement.garment_type_id` |
| R9 | A garment type **offers** customization options | 1 : N | A type may offer no options: optional. Every option belongs to exactly one type: mandatory | `customization_option.garment_type_id` |
| R10 | A customer **is measured for** garment measurements (*Measurement*) | M : N | A customer may have no measurements yet: optional. A measurement field may not have been taken for anyone yet: optional | Table `measurement` |
| R11 | A garment **has chosen** customization options (*Garment customization*) | M : N | A garment may have no options: optional. An option may not have been chosen for any garment yet: optional | Table `garment_customization` |

Rules the diagram can't show, which triggers and procedures enforce:

- **R1:** sub accounts go one level deep only. A family member can't have family members of its own.
- **R4 and R5:** an order always has at least one garment. A garment reaches its order through its fabric (Order 1–N Fabric 1–N Garment).
- **R5:** every fabric is used by at least one garment. This is checked when a change is saved rather than after each statement, so a fabric and its first garment can be added together, and a fabric can be removed together with its last garment.
- **R10, *Measurement*:** each row holds one value with its unit (`in` or `cm`) and the date it was taken. Taking a measurement again adds a new dated row, so the history is kept, and the screens show the latest value.
- **R11, *Garment customization*:** an option must be offered for the garment's own type, and a garment has at most one option per category (a collar is Band or Shirt, not both).
- **Delivered and cancelled orders are locked:** their fabrics, garments and chosen options can no longer change.

### 4.3 ER diagram (Crow's Foot)

Entity names are the table names in `database/tailorflow.sql`. Each line's ends show, for the entity at that end, how many can take part: a bar is exactly one, a circle is zero (optional), and a crow's foot is many. The two many-to-many relationships, *Measurement* and *Garment customization*, are drawn as lines; the table after the diagram lists their attributes.

```mermaid
erDiagram
    customer |o--o{ customer : "has family member (R1)"
    customer ||--o{ orders : "places (R2)"
    orders |o--o{ orders : "is altered by (R3)"
    orders ||--|{ fabric : "includes (R4)"
    fabric ||--|{ garment : "is made into (R5)"
    garment_type ||--o{ garment : "classifies (R6)"
    worker |o--o{ garment : "works on (R7)"
    garment_type ||--o{ garment_measurement : "needs (R8)"
    garment_type ||--o{ customization_option : "offers (R9)"
    customer }o--o{ garment_measurement : "is measured for: Measurement (R10)"
    garment }o--o{ customization_option : "has chosen: Garment customization (R11)"

    customer {
        int customer_id PK
        int main_account_id FK "sub accounts only"
        varchar name
        varchar phone UK "main accounts only"
        varchar address "main accounts only"
        date date_registered
    }
    worker {
        int worker_id PK
        varchar name
        varchar phone UK
        varchar role
        boolean available
    }
    garment_type {
        int garment_type_id PK
        varchar type_name UK
    }
    garment_measurement {
        int garment_measurement_id PK
        int garment_type_id FK
        varchar measurement_name
    }
    customization_option {
        int option_id PK
        int garment_type_id FK
        varchar category
        varchar option_name
    }
    orders {
        int order_id PK
        int customer_id FK
        int original_order_id FK "alterations only"
        varchar order_type
        date order_date
        date delivery_date
        numeric total_price
        int number_of_garments "derived"
        varchar status
        varchar payment_status
    }
    fabric {
        int fabric_id PK
        int order_id FK
        varchar fabric_type
        varchar color
    }
    garment {
        int garment_id PK
        int fabric_id FK
        int garment_type_id FK
        int worker_id FK
        varchar status
        text notes
    }
```

The attributes of the two many-to-many relationships:

| Relationship | Table | Attributes |
| --- | --- | --- |
| *Measurement* (R10) | `measurement` | measurement_id (PK), customer_id (FK → Customer), garment_measurement_id (FK → Garment measurement), value NUMERIC(5,2) (more than 0), unit VARCHAR(2) (`in` by default, or `cm`), date_recorded DATE (today by default) |
| *Garment customization* (R11) | `garment_customization` | garment_id (FK → Garment) and option_id (FK → Customization option); the pair is the primary key. Removing a garment removes its choices too |

### 4.4 Why 8 entities and 10 tables

The brief asks for at least 6–8 entities. The model has 8: Customer, Worker, Garment type, Garment measurement, Customization option, Order, Fabric and Garment. Each one is something the shop deals with in its own right.

The other two tables hold relationships, not things:

- **`measurement`** links a customer to a measurement field (R10) and records the value, its unit and the date it was taken. A value only makes sense for one person and one field, so it is data about the link between them. Its own key, `measurement_id`, lets the same person have the same measurement taken more than once, which keeps the history.
- **`garment_customization`** links a garment to the options chosen for it (R11). A many-to-many relationship can't be stored as a column on either side, so it needs a table of its own.

Modeling them as relationships keeps the ER diagram true to the business, and storing them as tables loses no data.

## 5. Database design and implementation

The whole database is built by one script, `database/tailorflow.sql`. It creates every table, constraint, index, view, trigger and stored procedure, then loads the sample data. It runs as one transaction and drops the old objects first, so it can be run again at any time to reset the database. A second script, `database/rule_checks.sql`, tries to break every rule (section 5.8).

Any later card that changes the database also updates this section.

### 5.1 Relational schema

The 8 entities and 2 many-to-many relationships of section 4 become 10 tables. Each line joins a foreign key (named on the line) to the primary key it points to. The same schema is in `docs/schema.dbml`, which can be pasted into [dbdiagram.io](https://dbdiagram.io) to draw it as an image.

```mermaid
erDiagram
    customer |o--o{ customer : "main_account_id"
    customer ||--o{ orders : "customer_id"
    orders |o--o{ orders : "original_order_id"
    orders ||--|{ fabric : "order_id"
    fabric ||--|{ garment : "fabric_id"
    garment_type ||--o{ garment : "garment_type_id"
    worker |o--o{ garment : "worker_id"
    garment_type ||--o{ garment_measurement : "garment_type_id"
    garment_type ||--o{ customization_option : "garment_type_id"
    customer ||--o{ measurement : "customer_id"
    garment_measurement ||--o{ measurement : "garment_measurement_id"
    garment ||--o{ garment_customization : "garment_id"
    customization_option ||--o{ garment_customization : "option_id"

    customer {
        int customer_id PK
        int main_account_id FK
        varchar name
        varchar phone UK
        varchar address
        date date_registered
    }
    worker {
        int worker_id PK
        varchar name
        varchar phone UK
        varchar role
        boolean available
    }
    garment_type {
        int garment_type_id PK
        varchar type_name UK
    }
    garment_measurement {
        int garment_measurement_id PK
        int garment_type_id FK
        varchar measurement_name
    }
    customization_option {
        int option_id PK
        int garment_type_id FK
        varchar category
        varchar option_name
    }
    orders {
        int order_id PK
        int customer_id FK
        int original_order_id FK
        varchar order_type
        date order_date
        date delivery_date
        numeric total_price
        int number_of_garments
        varchar status
        varchar payment_status
    }
    fabric {
        int fabric_id PK
        int order_id FK
        varchar fabric_type
        varchar color
    }
    garment {
        int garment_id PK
        int fabric_id FK
        int garment_type_id FK
        int worker_id FK
        varchar status
        text notes
    }
    garment_customization {
        int garment_id PK, FK
        int option_id PK, FK
    }
    measurement {
        int measurement_id PK
        int customer_id FK
        int garment_measurement_id FK
        numeric value
        varchar unit
        date date_recorded
    }
```

### 5.2 Normalization (3NF, table by table)

A table is in:

- **1NF** when every column holds one value (no lists or repeating groups) and the table has a primary key.
- **2NF** when it is in 1NF and every non-key column depends on the *whole* key. This can only fail when the key has more than one column.
- **3NF** when it is in 2NF and no non-key column depends on another non-key column (no transitive dependency).

Every primary key except `garment_customization`'s is one number column, so 2NF holds automatically for those tables. The check that matters is 3NF.

| Table | Key | Non-key columns depend on | Why it is in 3NF |
| --- | --- | --- | --- |
| `customer` | customer_id | customer_id → main_account_id, name, phone, address, date_registered | Each column is a fact about one person. The phone and address are stored once, on the main account; a sub account holds neither, and screens read them through `main_account_id`. Storing them on sub accounts too would copy the main account's values and break 3NF. |
| `worker` | worker_id | worker_id → name, phone, role, available | Each column describes the worker. `phone` is unique, so it is a second candidate key, and a dependency on a candidate key is allowed. |
| `garment_type` | garment_type_id | garment_type_id → type_name | One non-key column, so no transitive dependency is possible. `type_name` is also a candidate key. |
| `garment_measurement` | garment_measurement_id | garment_measurement_id → garment_type_id, measurement_name | The pair (garment_type_id, measurement_name) is unique, so it is a candidate key. Neither column depends on the other alone. |
| `customization_option` | option_id | option_id → garment_type_id, category, option_name | The three columns together are unique (a candidate key). The same option name can appear in two categories, so `category` does not depend on `option_name`. |
| `orders` | order_id | order_id → customer_id, original_order_id, order_type, order_date, delivery_date, total_price, number_of_garments, status, payment_status | Each column describes this order. `number_of_garments` is a stored count of the order's garments; see the note below. |
| `fabric` | fabric_id | fabric_id → order_id, fabric_type, color | Each column describes one piece of cloth. |
| `garment` | garment_id | garment_id → fabric_id, garment_type_id, worker_id, status, notes | The garment has no `order_id`: the order follows from its fabric (fabric_id → order_id). Storing `order_id` here too would be a transitive dependency, garment_id → fabric_id → order_id, which breaks 3NF (decision D12). |
| `garment_customization` | (garment_id, option_id) | none | The table has no non-key columns, so 2NF and 3NF hold. |
| `measurement` | measurement_id | measurement_id → customer_id, garment_measurement_id, value, unit, date_recorded | Each row is one value taken on one date. The same customer and field have many rows over time (the history), so (customer_id, garment_measurement_id) is not a key, and the table has its own. `unit` belongs to the value it was taken in. |

**Note on `orders.number_of_garments`.** This column can be worked out by counting the order's garments, so it repeats data stored elsewhere. It doesn't break 3NF, which is about dependencies between columns of the same row, but it could go out of date. It is kept so the order list doesn't have to count garments on every read, and the trigger `trg_garment_sync_order` recounts it whenever a garment is added or removed. The app can't set it: `trg_orders_rules` always recounts it. Checks 27 and 50 prove it always matches the real count.

### 5.3 Tables, keys and constraints (DDL)

Every primary key, foreign key, UNIQUE and CHECK constraint has a name, so a refused change names the rule it broke. Two tables as examples:

```sql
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
```

**Primary keys.** Every table except `garment_customization` has a number key that the database assigns (`GENERATED ALWAYS AS IDENTITY`), so the app can't type one in or reuse one. Real-world values such as phone numbers are not keys: a family shares one phone, and a phone number can change. `garment_customization` is keyed by its two foreign keys, so a garment can't have the same option twice.

**Foreign keys.** Every link in section 5.1 is a foreign key, so a row can't point to something that doesn't exist, and a row that others point to can't be deleted. One foreign key cascades: removing a garment removes its chosen options (`fk_gc_garment … ON DELETE CASCADE`). Nothing else cascades, so a customer with orders, for example, can't be deleted by accident.

**Every named constraint:**

| Table | Constraint | Type | Rule |
| --- | --- | --- | --- |
| `customer` | pk_customer | PRIMARY KEY | customer_id identifies the customer |
| `customer` | fk_customer_main | FOREIGN KEY | A sub account's main_account_id is an existing customer |
| `customer` | uq_customer_phone | UNIQUE | No two main accounts share a phone |
| `customer` | chk_customer_phone | CHECK | A phone is 11 digits starting with 03 |
| `customer` | chk_customer_name | CHECK | The name isn't blank |
| `customer` | chk_customer_addr | CHECK | The address isn't blank |
| `customer` | chk_customer_not_own_main | CHECK | A customer can't be their own main account |
| `customer` | chk_customer_account | CHECK | A main account has a phone and an address; a sub account has neither |
| `worker` | pk_worker | PRIMARY KEY | worker_id identifies the worker |
| `worker` | uq_worker_phone | UNIQUE | No two workers share a phone |
| `worker` | chk_worker_phone | CHECK | A phone is 11 digits starting with 03 |
| `worker` | chk_worker_name | CHECK | The name isn't blank |
| `worker` | chk_worker_role | CHECK | The role is cutter, stitcher, embroiderer or finisher |
| `garment_type` | pk_garment_type | PRIMARY KEY | garment_type_id identifies the type |
| `garment_type` | uq_garment_type_name | UNIQUE INDEX | Type names are unique regardless of capitals and outer spaces (a UNIQUE constraint can't compare lower-cased values, so this is a named unique index) |
| `garment_type` | chk_garment_type_name | CHECK | The name isn't blank |
| `garment_measurement` | pk_garment_measurement | PRIMARY KEY | garment_measurement_id identifies the field |
| `garment_measurement` | fk_gm_garment_type | FOREIGN KEY | The field belongs to an existing garment type |
| `garment_measurement` | uq_gm_type_name | UNIQUE | A type doesn't have the same field twice |
| `garment_measurement` | chk_gm_name | CHECK | The field name isn't blank |
| `customization_option` | pk_customization_option | PRIMARY KEY | option_id identifies the option |
| `customization_option` | fk_co_garment_type | FOREIGN KEY | The option belongs to an existing garment type |
| `customization_option` | uq_co_type_cat_name | UNIQUE | A type doesn't offer the same option twice in one category |
| `customization_option` | chk_co_category | CHECK | The category isn't blank |
| `customization_option` | chk_co_option_name | CHECK | The option name isn't blank |
| `orders` | pk_orders | PRIMARY KEY | order_id identifies the order |
| `orders` | fk_orders_customer | FOREIGN KEY | The order belongs to an existing customer |
| `orders` | fk_orders_original | FOREIGN KEY | An alteration points to an existing order |
| `orders` | chk_orders_type | CHECK | The type is new or alteration |
| `orders` | chk_orders_alteration | CHECK | An alteration names its original order; a new order doesn't |
| `orders` | chk_orders_not_self | CHECK | An order can't be an alteration of itself |
| `orders` | chk_orders_dates | CHECK | The delivery date is on or after the order date |
| `orders` | chk_orders_price | CHECK | The price is zero or more |
| `orders` | chk_orders_count | CHECK | The garment count is zero or more |
| `orders` | chk_orders_status | CHECK | The status is booked, cutting, stitching, ready, delivered or cancelled |
| `orders` | chk_orders_payment | CHECK | The payment status is unpaid, advance or paid |
| `fabric` | pk_fabric | PRIMARY KEY | fabric_id identifies the fabric |
| `fabric` | fk_fabric_order | FOREIGN KEY | The fabric belongs to an existing order |
| `fabric` | chk_fabric_type | CHECK | The fabric type isn't blank |
| `fabric` | chk_fabric_color | CHECK | The colour isn't blank |
| `garment` | pk_garment | PRIMARY KEY | garment_id identifies the garment |
| `garment` | fk_garment_fabric | FOREIGN KEY | The garment is made from an existing fabric |
| `garment` | fk_garment_type | FOREIGN KEY | The garment has an existing type |
| `garment` | fk_garment_worker | FOREIGN KEY | An assigned worker exists |
| `garment` | chk_garment_status | CHECK | The status is not_started, cutting, stitching or completed |
| `garment_customization` | pk_garment_customization | PRIMARY KEY | A garment has each option at most once |
| `garment_customization` | fk_gc_garment | FOREIGN KEY | The choice belongs to an existing garment, and goes when the garment is removed |
| `garment_customization` | fk_gc_option | FOREIGN KEY | The chosen option exists |
| `measurement` | pk_measurement | PRIMARY KEY | measurement_id identifies one recorded value |
| `measurement` | fk_measurement_cust | FOREIGN KEY | The value belongs to an existing customer |
| `measurement` | fk_measurement_gm | FOREIGN KEY | The value is for an existing measurement field |
| `measurement` | chk_measurement_value | CHECK | The value is more than 0 |
| `measurement` | chk_measurement_unit | CHECK | The unit is in or cm |

Columns that must always have a value are `NOT NULL` (see the snippets above and section 4.1).

**Indexes.** Primary keys and UNIQUE constraints get an index automatically. These extra indexes speed up the searches the app runs most:

| Index | On | Used for |
| --- | --- | --- |
| idx_customer_name | customer (lower(name)) | Finding a customer by name, regardless of capitals |
| idx_customer_main | customer (main_account_id) | Listing a main account's family members |
| idx_orders_customer | orders (customer_id) | A customer's orders |
| idx_orders_open_due | orders (delivery_date), open orders only | Upcoming deliveries |
| idx_fabric_order | fabric (order_id) | An order's fabrics |
| idx_garment_fabric | garment (fabric_id) | A fabric's garments, and so an order's garments |
| idx_garment_worker | garment (worker_id) | A worker's garments |
| idx_measurement_lookup | measurement (customer_id, garment_measurement_id, date_recorded DESC) | A customer's latest measurements |

### 5.4 Views

| View | Used on | What it returns |
| --- | --- | --- |
| `vw_upcoming_orders` | Home screen | Open orders due within the next 7 days, overdue ones included, soonest first, with the days left. A family member's order shows the main account's phone, since that is the number to call. |
| `vw_latest_measurements` | Customer profile | The most recent value of each of a customer's measurements, with its unit and date, so the history stays in `measurement` and the screens show only the latest. |
| `vw_garment_details` | Order detail | One row per garment with its order, type, fabric, worker and chosen options (for example "Collar: Band, Cuff: Square"). |

### 5.5 Triggers

The business rules that a CHECK constraint can't express, because they compare rows or tables, are triggers. Each one refuses a change with a plain-language message, which the app shows on screen as it is.

| Trigger | Table | Runs | Function | Rules |
| --- | --- | --- | --- | --- |
| `trg_customer_rules` | customer | Before insert, or update of main_account_id | `fn_customer_rules` | A sub account must link to a main account, not to another sub account; a customer with family members can't become a sub account (one level only) |
| `trg_orders_rules` | orders | Before insert or update | `fn_orders_rules` | A new order starts as booked with 0 garments. An alteration must be of a delivered order of the same customer. Delivered and cancelled orders can't change. The customer and order type can't change after booking. An order can be cancelled only before cutting starts, and delivered only when it is ready and paid. The in-progress statuses and ready follow the garments (using `fn_derive_order_status`), and the garment count is always recounted. |
| `trg_fabric_rules` | fabric | Before insert, update or delete | `fn_fabric_rules` | A fabric can't move to another order; fabrics of delivered or cancelled orders can't change |
| `trg_fabric_has_garment` | fabric | After insert, checked when the change is saved | `fn_fabric_has_garment` | A new fabric must be used by at least one garment |
| `trg_garment_rules` | garment | Before insert or update | `fn_garment_rules` | A garment can only use a fabric of its own order and can't change type. Garments of delivered or cancelled orders can't change. An unavailable worker can't be given new work, and work can't start without a worker. |
| `trg_garment_delete_rules` | garment | Before delete | `fn_garment_delete_rules` | A garment can be removed only if work on it hasn't started, not from a delivered or cancelled order, and never the order's last garment |
| `trg_garment_leaves_fabric` | garment | After delete, or update of fabric_id, checked when the change is saved | `fn_fabric_has_garment` | A fabric can't be left without garments (unless the fabric is removed too) |
| `trg_garment_sync_order` | garment | After insert, delete, or update of status | `fn_garment_sync_order` | Recounts the order's garments and moves the order to the status its garments imply; this is how an order becomes ready once every garment is completed |
| `trg_customization_rules` | garment_customization | Before insert, update or delete | `fn_customization_rules` | The option must be offered for the garment's type, with at most one option per category; options of delivered or cancelled orders can't change |

`fn_derive_order_status` is a helper, not a trigger function. It works out an open order's status from its garments: all completed gives ready; any stitching or completed gives stitching; any cutting gives cutting; otherwise booked.

`trg_fabric_has_garment` and `trg_garment_leaves_fabric` are constraint triggers that are checked when the change is saved (`DEFERRABLE INITIALLY DEFERRED`), not after each statement. This lets `sp_create_order` add the fabrics before their garments, and lets a fabric be removed together with its last garment.

### 5.6 Stored procedures

Both procedures are called with `CALL`, and each runs as one unit: if any step fails, nothing is saved.

**`sp_create_order`** creates a complete order in one step: the order, its fabrics, its garments and each garment's chosen options. This applies the business rule that an order is not added until all its details are entered.

- Inputs: the customer, order type (and the original order for an alteration), order and delivery dates, price, payment status, the fabrics as a JSON list, and the garments as a JSON list. Each garment names its type, which of the order's fabrics it uses, an optional worker and notes, and its chosen options.
- Output: the new order's id.
- It refuses an order with no fabric or no garment, no delivery date, a fabric without a type or colour, a garment without a type, a garment that uses a fabric not in this order, or a fabric no garment uses. Every row it adds also passes the triggers in section 5.5.

```sql
CALL sp_create_order(1, 'new', NULL, CURRENT_DATE, CURRENT_DATE + 10, 5000, 'advance',
     '[{"fabric_type":"Lawn","color":"White"}]',
     '[{"garment_type_id":1,"fabric_index":0,"option_ids":[1,4]}]', NULL);
```

**`sp_record_measurements`** records a set of a customer's measurements, dated today.

- Inputs: the customer and a JSON list of values, each with its measurement field and unit.
- Output: how many values were saved.
- Blank values are skipped, so the tailor can leave out fields that haven't changed. It refuses an unknown customer, input that isn't a list, and a set with no values at all. Each value adds a new row, so the history is kept (section 4.2, R10).

### 5.7 Sample data

The script loads invented sample data, enough to show every screen and every rule. Dates are set relative to the day the script is run, so the upcoming-deliveries list always has entries.

| Table | Rows |
| --- | --- |
| customer | 10 (8 main accounts, 2 sub accounts) |
| worker | 5 (1 unavailable) |
| garment_type | 5 |
| garment_measurement | 30 |
| customization_option | 36 |
| orders | 11 |
| fabric | 17 |
| garment | 22 |
| garment_customization | 67 |
| measurement | 105 |

**Customers.** Every name is invented and every phone is an obvious dummy (0300-00001xx).

| ID | Name | Account | Phone |
| --- | --- | --- | --- |
| 1 | Bilal Ahmed | Main account | 03000000101 |
| 2 | Bilal Ahmad | Main account | 03000000102 |
| 3 | Saad Mirza | Main account | 03000000103 |
| 4 | Usman Tariq | Main account | 03000000104 |
| 5 | Haris Qureshi | Main account | 03000000105 |
| 6 | Kamran Shah | Main account | 03000000106 |
| 7 | Adeel Khan | Main account | 03000000107 |
| 8 | Faisal Iqbal | Main account | 03000000108 |
| 9 | Zain Ahmed | Sub account of 1 (Bilal Ahmed) | uses 03000000101 |
| 10 | Owais Ahmed | Sub account of 1 (Bilal Ahmed) | uses 03000000101 |

Bilal Ahmed and Bilal Ahmad are two different customers with almost the same name, which shows why the tailor finds a customer by phone.

**Workers** (phones 0300-00002xx): Rashid (stitcher), Imran (cutter), Nadeem (embroiderer, unavailable), Zubair (stitcher) and Akram (finisher).

**Garment types**, with their measurement fields and option categories:

| Type | Measurement fields | Option categories |
| --- | --- | --- |
| Shalwar Kameez | Kameez length, Chest, Waist, Hip, Shoulder, Sleeve, Collar, Daman, Shalwar length, Pancha | Collar, Cuff, Daman, Pockets |
| Kurta | Length, Chest, Shoulder, Sleeve, Collar | Collar, Daman, Placket |
| Waistcoat | Length, Chest, Waist, Shoulder | Buttons, Neck, Pockets |
| Trouser | Length, Waist, Hip, Thigh, Bottom | Fit, Pleats, Pockets |
| Sherwani | Length, Chest, Waist, Shoulder, Sleeve, Collar | Buttons, Collar, Embroidery |

**Orders.** Days are counted from the day the script is run (−16 means 16 days ago).

| Order | Customer | Type | Ordered | Due | Garments | Status | Payment | Price (Rs) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Bilal Ahmed | new | −30 | −16 | 2 | delivered | paid | 9,000 |
| 2 | Saad Mirza | new | −10 | today | 3 | ready | paid | 15,500 |
| 3 | Bilal Ahmed | new | −6 | +8 | 2 | stitching | advance | 9,500 |
| 4 | Usman Tariq | new | −5 | +2 | 1 | cutting | unpaid | 3,500 |
| 5 | Haris Qureshi | new | −2 | +4 | 4 | booked | advance | 18,000 |
| 6 | Kamran Shah | new | −60 | −45 | 1 | delivered | paid | 28,000 |
| 7 | Kamran Shah | alteration of 6 | −3 | +1 | 1 | stitching | unpaid | 800 |
| 8 | Adeel Khan | new | −12 | +5 | 5 | stitching | paid | 24,000 |
| 9 | Faisal Iqbal | new | −4 | +12 | 1 | cancelled | advance | 4,000 |
| 10 | Bilal Ahmad | new | −1 | +14 | 1 | booked | unpaid | 6,500 |
| 11 | Zain Ahmed (sub account of 1) | new | −12 | −1 | 1 | stitching | advance | 5,500 |

Between them, the orders cover every status, an alteration, a cancelled order, a family member's order, and an overdue order (11).

### 5.8 How the rules are proven

`database/rule_checks.sql` runs 76 checks against the sample data. Each one tries to break a rule and expects the database to refuse, or makes an allowed change and expects it to work. It runs inside a transaction that is rolled back, so nothing is saved. Its header maps every acceptance criterion of US-1.1 to US-1.3 and US-1.7 to the checks that prove it.

`scripts/check-database.sh` runs on every pull request (GitHub Actions, PostgreSQL 18). It builds the database twice, to prove the script can be re-run. It then runs every check and confirms the data is exactly as it was before. The output ends with `76 of 76 checks passed` and `The data is unchanged after the checks`.

## 6. Application design and flow

*To be written in US-9.5: the framework and how it connects to PostgreSQL (React → Express → `pg` pool → PostgreSQL), the wireframes, and a flow diagram of the main user journeys.*

## 7. Screens and SQL queries

*To be written in US-9.6, from `docs/screens.md` and `docs/sql-queries.md`: every screen, every SQL query with its purpose, and the CRUD operations of each screen.*

## 8. Team contributions

*To be written in US-9.7, from the card owners and the Git history, and confirmed by both members.*
