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

| | |
| --- | --- |
| **Course** | CS 341 Database Systems (101949), Fall 2026 |
| **Project** | TailorFlow: Tailor Management System |
| **Team** | Two members (names and ERPs on the submitted copy) |

This repository is public, so the team members' names and ERPs are not kept in it. They are on the title page of the report as submitted.

## 2. Business scenario and research

### 2.1 Business domain, problem and purpose

**Domain.** Tailoring of made-to-measure gents clothing, such as shalwar kameez, kurtas and waistcoats (decision D10). A tailor's shop takes a customer's measurements, takes the fabric for an order, and has its workers cut and stitch each garment to the customer's choice of design.

**Problem.** A single garment can be made in many ways: the measurements differ from one type of garment to another, and the customer chooses the collar, cuffs, pockets and other details. The apps made for tailors are rigid. They fix the order in which details are entered, use one measurement unit for everything, and can't record fabric or new kinds of garment. Many traditional tailors find them tedious, so they keep their records in books. Books take up space, are slow to search, and make it hard to see which orders are due.

**Purpose.** TailorFlow is an OLTP web app that the tailor or shop manager uses at the counter all day. It records customers and their families, each customer's measurements for each type of garment, and orders with their fabrics, garments and design choices. It assigns each garment to a worker and follows the order from booking through cutting and stitching to delivery and payment. The aim is an app simple enough that an experienced tailor prefers it to the record book, and flexible enough that no detail has to be left out.

**Significance.** Every order is in one place and can be found by phone number in seconds. The shop sees at a glance what is due today, what is overdue and what is ready for pickup. The rules of the trade are kept by the database itself (section 3.2), so a mistake such as delivering an unpaid order, or cancelling one that has already been cut, is refused whichever screen it comes from.

### 2.2 Interview findings

Before defining the scenario we interviewed a working tailor about how a tailoring shop runs day to day. The recording is submitted separately as the proof of interview (US-9.1). Most of what he described matched what we expected, such as the kinds of garment and the optional design choices, which gave us confidence in the plan. Four findings changed the system:

| What the tailor told us | How it shaped TailorFlow |
| --- | --- |
| Customers care a great deal about the design of each garment, and the tailor tries to meet every request. | Each garment type has its own design options, grouped by category (Collar, Cuff, Pockets…). The tailor can add new garment types, options and categories at any time (sections 7.10 and 7.12). A garment may have no options at all, and has at most one per category (decision D2). |
| Each fabric is kept for its own order and never mixed with a similar fabric from another order. | Every fabric belongs to exactly one order and can't move to another. A garment can only be made from a fabric of its own order, and one fabric can be used for several garments of that order (section 4.2, R4 and R5). |
| A customer's measurements are reused, but each type of garment needs different measurements. | Each garment type has its own list of measurements. The measurement form shows only the ones the chosen type needs, all on one screen and in any order (section 7.13). Old values are kept, so the tailor can see how a measurement changed (decision D4). |
| The price is at the tailor's discretion. It depends on the season, the urgency, the garment, the cloth and how complex the work is. | The tailor types in the price of each order. Automatic pricing was ruled out (product backlog, "Won't do"), because it would rarely give a price the tailor would accept. |

### 2.3 Existing applications

We studied two apps made for tailors and shop managers, **E-Tailors** and **Smart Tailors**. They look and work much alike, but differ in a few important ways.

**E-Tailors**

- *Features:* tabs for customers, orders and workers; a step-by-step form for adding an order or a customer; lists of all customers, orders and workers; search by name.
- *Strengths:* a simple interface that is easy to move around; the step-by-step form guides a new user; everything can be seen at a glance.
- *Limitations:* the home page is crowded with analytics that a tailor doesn't need day to day. One measurement unit is used for everything. There is no way to record fabric or materials, or to customize an existing type of garment. The step-by-step entry is fixed, so the tailor can't, for example, take the lower measurements first. New types of garment can't be added. Customers can only be found by name.

**Smart Tailors**

- *Features:* the same tab navigation as E-Tailors, with fewer tabs; filters for workers, orders and customers; custom types of garment can be added.
- *Strengths:* the filters make the right entry much easier to find. It is the only one of the two where the tailor can add new types of garment.
- *Limitations:* with fewer tabs, more is packed onto each screen, which is harder for someone who isn't comfortable with technology. Otherwise it shares E-Tailors' problems: a cluttered home page, no variety among workers, the same limits on design freedom, and the fixed step-by-step entry. Customers are found by name. The same name can be spelled in several ways, so a customer can be hard to find.

**Compared with TailorFlow**

| | E-Tailors | Smart Tailors | TailorFlow |
| --- | --- | --- | --- |
| Find a customer | By name | By name | By phone number or by name (section 7.4) |
| Home page | Analytics | Analytics | Only what needs attention today: due today, due this week, overdue, ready, and the next deliveries (section 7.3) |
| Screens | Simple tabs | Fewer tabs, crowded screens | Five areas in the menu, one task per screen |
| Measurement entry | Fixed order, one unit | Fixed order, one unit | One form per garment type, any order, inches or cm for each value, history kept |
| New garment types | No | Yes | Yes, with their own measurements and design options |
| Design options per garment | Not for existing types | Not for existing types | Yes, by category, at most one per category |
| Fabric | Not recorded | Not recorded | Recorded per order, and linked to the garments made from it |
| Workers | No variety | No variety, but filters | A role for each (cutter, stitcher, embroiderer, finisher) and whether they are available; filters by role and availability (section 7.15) |
| Filters on orders | Fewer | More | Status, payment and delivery window, with search by order number, phone or name (section 7.19) |

TailorFlow keeps the strengths of both apps: E-Tailors' simple navigation and Smart Tailors' filters and custom garment types. It avoids their common limitations.

## 3. Business rules and use cases

### 3.1 Users

TailorFlow has **one type of user**: the tailor or shop manager, who runs the counter and the workshop. Workers and customers don't use the app themselves. Since there is only one type of user, the app has no logins (product backlog, "Won't do").

### 3.2 Business rules

The rules come from the interview and the research (section 2), and from decisions D2, D3, D4, D10 and D11 in the product backlog. Each one is enforced by the database itself, so no screen can get around it, and the app shows the database's message when a change is refused. The last column names the constraint, trigger or procedure that enforces the rule; sections 5.3 to 5.6 explain them, and `database/rule_checks.sql` proves each one (section 5.8).

**Customers**

| # | Rule | Enforced by |
| --- | --- | --- |
| BR1 | A customer is either a **main account**, with a name, phone number and address, or a **family member** (sub account) of one main account, with only a name. A family member uses the main account's phone and address (decision D11). | `chk_customer_account`, `fk_customer_main` |
| BR2 | A main account's phone number is unique, and is a Pakistani mobile number (03 followed by 9 digits). | `uq_customer_phone`, `chk_customer_phone` |
| BR3 | Family accounts go one level deep: a family member can't have family members of its own. | `trg_customer_rules` |
| BR4 | A customer is added only when every required detail is entered. The registration date is set automatically. | `NOT NULL`, `chk_customer_name`, `chk_customer_addr` |

**Workers**

| # | Rule | Enforced by |
| --- | --- | --- |
| BR5 | A worker has a name, a unique phone number and a role: cutter, stitcher, embroiderer or finisher. A worker is added only when all of these are entered. | `uq_worker_phone`, `chk_worker_phone`, `chk_worker_name`, `chk_worker_role` |
| BR6 | A worker marked unavailable can't be given new work, but keeps the garments they already have. | `trg_garment_rules` |

**Garment types and measurements**

| # | Rule | Enforced by |
| --- | --- | --- |
| BR7 | Each garment type has a unique name, whatever its capitals or spaces ("Kurta" and "kurta " are the same). | `uq_garment_type_name` |
| BR8 | Each garment type has its own measurements and its own design options, grouped by category. A measurement name is unique within its type, and so is an option within its category. | `uq_gm_type_name`, `uq_co_type_cat_name` |
| BR9 | A measurement or design option that is already in use can't be removed. | `fk_measurement_gm`, `fk_gc_option` |
| BR10 | Every measurement value is greater than zero, in inches or centimetres. Measuring again adds a new dated value and keeps the old one; the screens show the latest (decision D4). | `chk_measurement_value`, `chk_measurement_unit`, `sp_record_measurements`, `vw_latest_measurements` |

**Orders**

| # | Rule | Enforced by |
| --- | --- | --- |
| BR11 | An order belongs to exactly one customer. A customer can have zero or many orders, and each family member has their own (decision D11). | `fk_orders_customer` |
| BR12 | An order is added only when all its details are entered: at least one fabric and one garment, the delivery date, the price and the payment. It is saved completely or not at all. | `sp_create_order` |
| BR13 | The delivery date is on or after the order date, and the price is not negative. The tailor sets the price. | `chk_orders_dates`, `chk_orders_price` |
| BR14 | An order's status is always one of booked, cutting, stitching, ready, delivered and cancelled, and a new order starts as booked. Its payment is unpaid, advance or paid. | `chk_orders_status`, `chk_orders_payment`, `trg_orders_rules` |
| BR15 | While an order is open, its status follows its garments. It moves to cutting and stitching as work starts, and becomes **ready only when every garment is completed**. | `trg_garment_sync_order`, `fn_derive_order_status` |
| BR16 | An order can be cancelled only **before cutting starts**. | `trg_orders_rules` |
| BR17 | An order can be delivered only when it is ready **and paid** (decision D3). It is delivered as a whole: there is no partial delivery. | `trg_orders_rules` |
| BR18 | A delivered or cancelled order is final: neither it nor its fabrics, garments or design choices can change. | `trg_orders_rules`, `trg_fabric_rules`, `trg_garment_rules`, `trg_customization_rules` |
| BR19 | Altering garments from an earlier order is a **new order** of type alteration, linked to a delivered order of the same customer. | `chk_orders_alteration`, `trg_orders_rules` |
| BR20 | An order's number of garments always matches its garments. | `trg_orders_rules`, `trg_garment_sync_order` |

**Fabrics and garments**

| # | Rule | Enforced by |
| --- | --- | --- |
| BR21 | A fabric belongs to one order and can't move to another. It is used by at least one garment, and can be used by several garments of that order. | `fk_fabric_order`, `trg_fabric_rules`, `trg_fabric_has_garment`, `trg_garment_leaves_fabric` |
| BR22 | A garment is made from a fabric of its own order, and its type can't change. | `trg_garment_rules` |
| BR23 | A garment is assigned to at most one worker at a time, and a worker can have many garments. Work on a garment can't start until it has a worker. | `fk_garment_worker`, `trg_garment_rules` |
| BR24 | A garment has zero or many design options (decision D2). Each must be offered for the garment's type, and a garment has at most one option per category. | `trg_customization_rules` |
| BR25 | A garment can be removed from an order only if work on it hasn't started, and never if it is the order's last garment. | `trg_garment_delete_rules` |

**Changes from the first draft.** The rules in the first draft of this report were checked against the build, and four changed:

- A garment has *zero or many* design options, not one or many, since a plain garment is normal (decision D2).
- "An order can't be finished until the payment status is updated" now means it must be **paid** before delivery (decision D3).
- The unique phone number belongs to the main account, so a family can share one number (decision D11).
- Measurements keep their history instead of being overwritten (decision D4).

### 3.3 Use cases

These are the main tasks the tailor can perform. The CRUD column is that of the queries behind the task; section 7 shows each screen and its SQL.

| # | Use case | Screen | CRUD |
| --- | --- | --- | --- |
| UC1 | See what needs attention today | Home (7.3) | Read |
| UC2 | Register a customer | Register customer (7.5) | Create |
| UC3 | Add a family member to a customer | Add a family member (7.6) | Create |
| UC4 | Search for a customer by phone number or name | Customers (7.4) | Read |
| UC5 | View a customer's details, family, measurements and orders | Customer profile (7.7) | Read |
| UC6 | Edit a customer's details | Edit customer (7.8) | Update |
| UC7 | Record or update a customer's measurements for a garment type | Record and update measurements (7.13) | Create |
| UC8 | See the history of a measurement | Measurement history (7.14) | Read |
| UC9 | Add a garment type with its measurements and design options | Add a garment type (7.10) | Create |
| UC10 | Edit a garment type: rename, add, or remove what isn't used | Edit a garment type (7.12) | Create, Update, Delete |
| UC11 | Add a worker | Add a worker (7.16) | Create |
| UC12 | Search for workers by name or phone, role and availability | Workers (7.15) | Read |
| UC13 | View a worker's current garments, and edit the worker's details | Worker (7.17), Edit a worker (7.18) | Read, Update |
| UC14 | Create an order with its fabrics, garments and design choices | New order (7.22, 7.23) | Create |
| UC15 | Create an alteration of a delivered order | New alteration (7.24) | Create |
| UC16 | View and search orders by number, phone, name, status, payment or delivery date | Orders (7.19) | Read |
| UC17 | View upcoming and overdue deliveries | Upcoming deliveries (7.20) | Read |
| UC18 | View an order with its fabrics, garments and alterations | Order (7.21) | Read |
| UC19 | Assign a garment to a worker, or give it to another | Order (7.21) | Update |
| UC20 | Change a garment's status | Order (7.21) | Update |
| UC21 | Remove a garment from an order | Order (7.21) | Delete |
| UC22 | Update an order's payment status | Order (7.21) | Update |
| UC23 | Change an order's delivery date and price | Order (7.21) | Update |
| UC24 | Cancel an order | Order (7.21) | Update |
| UC25 | Mark an order as delivered | Order (7.21) | Update |

Every use case from the first draft is here. The others, such as UC1 (Home), UC3 (family members), UC15 (alterations) and UC23 (delivery date and price), were added as the app was built.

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

This section goes through every screen of TailorFlow: its purpose, what the tailor can do there, how they get there and leave, the CRUD operations it performs, and every SQL query behind it. It is built from `docs/screens.md` and `docs/sql-queries.md`, which each story kept up to date, and the SQL below is copied from the API code (`server/src`).

### 7.1 How a screen reaches the database

The screens never send SQL. A screen calls the API (for example `GET /api/orders/12`), and the API runs the SQL through a `pg` connection pool and returns JSON (section 6). So each query below is listed with the API call that runs it.

- **Parameters only.** Every value reaches PostgreSQL as a parameter (`$1, $2, …`), never pasted into the SQL text. This rules out SQL injection, and `server/test/sql-parameters.test.js` checks it on every run.
- **The database has the last word.** The API checks input first so it can show a message next to the right field, but the constraints and triggers of section 5 enforce every rule again. When one refuses a change, its message (for example "Order 5 can't be cancelled because cutting has already started.") is shown on screen as it is.
- **All or nothing.** An action that saves several rows runs them in one transaction (query 2) or in one stored procedure call (queries 43 and 49), so it is saved whole or not at all.
- **Numbering.** Queries are numbered 1 to 69 as in `docs/sql-queries.md`. A query used by more than one screen is shown in full the first time and referred to by its number after that.

Two queries are not tied to one screen:

**Query 1** (Read; `GET /api/health`): the connection check, on every screen. When the app opens it calls `GET /api/health`; if the API or the database can't be reached, a banner says so with **Try again**.

```sql
SELECT current_database() AS database, CURRENT_DATE AS today
```

Confirms the API can reach PostgreSQL, and shows which database it uses and the database server's date.

**Query 2** (transaction control; `withTransaction()` in `db.js`): for actions that save several rows, which are adding or editing a garment type and removing a garment.

```sql
BEGIN;
-- the statements of one action
COMMIT;   -- or ROLLBACK; if any of them fails
```

Saves all the rows of one action together or none of them.

### 7.2 CRUD by screen

| Section | Screen | Address | Create | Read | Update | Delete | Queries |
| --- | --- | --- | :-: | :-: | :-: | :-: | --- |
| 7.3 | Home | `/` |  | ✓ |  |  | 69, 56 |
| 7.4 | Customers | `/customers` |  | ✓ |  |  | 8, 9 |
| 7.5 | Register customer | `/customers/new` | ✓ | ✓ |  |  | 3, 4 |
| 7.6 | Add a family member | `/customers/new?main=<id>` | ✓ | ✓ |  |  | 7, 5, 6 |
| 7.7 | Customer profile | `/customers/<id>` |  | ✓ |  |  | 7, 10, 11, 12 |
| 7.8 | Edit customer | `/customers/<id>/edit` |  | ✓ | ✓ |  | 7, 13, 15, 3, 14 |
| 7.9 | Garment types | `/garment-types` |  | ✓ |  |  | 16 |
| 7.10 | Add a garment type | `/garment-types/new` | ✓ | ✓ |  |  | 17, 18, 19, 20 |
| 7.11 | Garment type | `/garment-types/<id>` |  | ✓ |  |  | 21, 22, 23 |
| 7.12 | Edit a garment type | `/garment-types/<id>/edit` | ✓ | ✓ | ✓ | ✓ | 21, 22, 23, 28, 17, 29, 30, 31, 32, 33, 34, 35, 36, 19, 20, 37 |
| 7.13 | Record and update measurements | `/customers/<id>/measurements/new` | ✓ | ✓ |  |  | 7, 12, 16, 21, 22, 23, 41, 42, 43 |
| 7.14 | Measurement history | `/customers/<id>/measurements/<measurement id>` |  | ✓ |  |  | 44, 45, 46 |
| 7.15 | Workers | `/workers` |  | ✓ |  |  | 24 |
| 7.16 | Add a worker | `/workers/new` | ✓ | ✓ |  |  | 25, 26 |
| 7.17 | Worker | `/workers/<id>` |  | ✓ |  |  | 27, 38 |
| 7.18 | Edit a worker | `/workers/<id>/edit` |  | ✓ | ✓ |  | 27, 38, 39, 25, 40 |
| 7.19 | Orders | `/orders` |  | ✓ |  |  | 50 |
| 7.20 | Upcoming deliveries | `/orders/upcoming` |  | ✓ |  |  | 56 |
| 7.21 | Order | `/orders/<id>` |  | ✓ | ✓ | ✓ | 51, 52, 53, 54, 57, 61, 58, 59, 60, 24, 62, 63, 64, 65, 66, 67, 68 |
| 7.22 | New order: choose the customer | `/orders/new` |  | ✓ |  |  | 8, 9 |
| 7.23 | New order | `/orders/new?customer=<id>` | ✓ | ✓ |  |  | 7, 10, 11, 12, 16, 21, 22, 23, 47, 48, 49 |
| 7.24 | New alteration | `/orders/new?customer=<id>&original=<order id>` | ✓ | ✓ |  |  | 7, 10, 11, 12, 51, 52, 53, 54, 16, 21, 22, 23, 47, 55, 48, 49 |
| 7.25 | Page not found | any other address |  |  |  |  | none |

Every screen also runs query 1 through the connection banner. Each screen's CRUD is that of its queries: a screen that only reads has Read alone.

### 7.3 Home (`/`)

**Purpose.** The start page. It shows what needs attention today and nothing more, since the research found that the home pages of existing apps are cluttered with analytics.

**What the tailor can do.**

- Four counts of open orders: **Due today**, **Due this week** (today and the next 7 days), **Overdue** and **Ready for pickup**. Each is a tile that opens the order list with the same filter, so the list shows exactly that many orders. The Overdue tile is red with a red edge when there are any.
- **Upcoming deliveries**: the next 5 open orders that are due in the next 7 days or overdue, soonest first, with **See all**.
- Quick actions: **Find customer**, **+ New customer** and **+ New order**.

**Getting there and leaving.** Opens first, and from **Home** in the menu. A tile opens Orders with its filter, **See all** opens Upcoming deliveries, an order number opens the order, and the quick actions open Customers, Register customer and New order.

**CRUD.** Read.

**SQL.** Query 69 counts in one pass over the open orders. Query 56 is also the Upcoming deliveries screen; Home shows its first 5 rows.

- **Query 69** (Read; `GET /api/orders/summary`). How many open orders are due today, due today or in the next 7 days, overdue, and ready for pickup, in one pass over the orders. Each count uses the same condition as the order list filter its tile opens (query 50 with `due=today`, `due=week`, `due=overdue` and `status=ready`), so the number on the tile is the number of orders the list shows. Delivered and cancelled orders count nowhere.

  ```sql
  SELECT count(*) FILTER (WHERE delivery_date = CURRENT_DATE)::int                          AS due_today,
         count(*) FILTER (WHERE delivery_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 7)::int AS due_this_week,
         count(*) FILTER (WHERE delivery_date < CURRENT_DATE)::int                           AS overdue,
         count(*) FILTER (WHERE status = 'ready')::int                                      AS ready
  FROM   orders
  WHERE  status NOT IN ('delivered', 'cancelled')
  ```

- **Query 56** (Read; `GET /api/orders/upcoming`). Open orders due in the next 7 days, and overdue ones, soonest first. The view leaves out delivered and cancelled orders, gives a family member's order the family's phone and counts the days left; an order is overdue when its days left are below 0. The join adds the main account's name, so a family member is shown as on Orders.

  ```sql
  SELECT u.order_id, u.order_type, u.customer_id, u.customer_name, u.phone, c.main_account_id,
         m.name AS main_account_name, u.order_date, u.delivery_date, u.days_left,
         u.days_left < 0 AS overdue, u.number_of_garments, u.total_price, u.status, u.payment_status
  FROM   vw_upcoming_orders u
  JOIN   customer c      ON c.customer_id = u.customer_id
  LEFT   JOIN customer m ON m.customer_id = c.main_account_id
  ORDER  BY u.delivery_date, u.order_id
  ```

### 7.4 Customers (`/customers`)

**Purpose.** Finds a customer quickly by phone number or name, the two things a customer gives at the counter.

**What the tailor can do.**

- One search box, "Phone number or name". Digits (spaces and dashes allowed) search phone numbers by any part; anything else searches names by any part, ignoring capitals. The search is kept in the address (`/customers?q=0321`), so Back returns to the same results.
- Each result shows the name, the phone and the number of orders. A main account lists its family members under it; a family member found by name says whose family they belong to.
- An empty search lists every customer. With no match: "No customer found" and **+ Register new customer**, filled in with what was typed.

**Getting there and leaving.** **Customers** in the menu, or **Find customer** on Home. A name opens the profile; **+ Register customer** opens Register customer.

**CRUD.** Read.

**SQL.** The API picks one of the two: query 8 for digits (or an empty search), query 9 for a name.

- **Query 8** (Read; `GET /api/customers?q=`). Phone search (any part of the number) and the empty search (`$1` is empty, so every main account matches). Each main account comes with its family members and everyone's number of orders.

  ```sql
  SELECT c.customer_id, c.name, c.phone, NULL::int AS main_account_id, NULL AS main_account_name,
         (SELECT count(*) FROM orders o WHERE o.customer_id = c.customer_id) AS order_count,
         COALESCE((SELECT json_agg(json_build_object(
                            'customer_id', s.customer_id, 'name', s.name,
                            'order_count', (SELECT count(*) FROM orders o WHERE o.customer_id = s.customer_id))
                          ORDER BY s.name, s.customer_id)
                   FROM customer s WHERE s.main_account_id = c.customer_id), '[]') AS family
  FROM   customer c
  WHERE  c.main_account_id IS NULL
  AND    c.phone LIKE '%' || $1 || '%'
  ORDER  BY c.name, c.customer_id
  ```

- **Query 9** (Read; `GET /api/customers?q=`). Name search (any part, capitals ignored). `%` and `_` in what was typed are escaped, so they match only themselves. A family member gets the main account's phone and name.

  ```sql
  SELECT c.customer_id, c.name, COALESCE(c.phone, m.phone) AS phone,
         c.main_account_id, m.name AS main_account_name, (SELECT count(*) FROM orders o WHERE o.customer_id = c.customer_id) AS order_count
  FROM   customer c
  LEFT   JOIN customer m ON m.customer_id = c.main_account_id
  WHERE  c.name ILIKE '%' || $1 || '%'
  ORDER  BY c.name, c.customer_id
  ```

### 7.5 Register customer (`/customers/new`)

**Purpose.** Adds a new customer (a main account) with a name, phone and address.

**What the tailor can do.**

- **Name**, **Phone** and **Address**, all required. Every missing or wrong field is marked with its own message before anything is sent.
- A phone that is already registered is refused with a link to that customer, and a link to add the new person to that customer's family instead.
- The registration date is set to today by the database.

**Getting there and leaving.** **+ Register customer** on Customers, **+ Register new customer** after a search with no match, or **+ New customer** on Home. **Save** opens the new profile; **Cancel** goes back.

**CRUD.** Create, Read.

**SQL.** In the order they run:

- **Query 3** (Read; `POST /api/customers`, `PUT /api/customers/:id`). Finds the customer who already has this phone, so a duplicate is refused with a link to them. When registering, `$2` is 0, so every customer counts; when editing, `$2` is the customer being edited, so keeping their own phone is fine. Run again if the insert or update hits `uq_customer_phone`, when two saves arrive at the same moment.

  ```sql
  SELECT customer_id, name FROM customer WHERE phone = $1 AND customer_id <> $2
  ```

- **Query 4** (Create; `POST /api/customers`). Registers a main account. The registration date is set by the column's default, `CURRENT_DATE`.

  ```sql
  INSERT INTO customer (name, phone, address) VALUES ($1, $2, $3) RETURNING customer_id
  ```

### 7.6 Add a family member (`/customers/new?main=<id>`)

**Purpose.** Adds a family member (a sub account) to a main account. Each family member has their own measurements and orders but shares the main account's phone and address (decision D11).

**What the tailor can do.**

- Only a **Name** field. The page says whose family the person joins.
- If the chosen customer is itself a family member, the page says so and links to the family's main account instead.

**Getting there and leaving.** **+ Add family member** on a main account's profile, or the link offered for a duplicate phone. **Save** opens the new profile; **Cancel** goes back to the main account.

**CRUD.** Create, Read.

**SQL.** Query 7 loads the main account to show its name. Queries 5 and 6 run on **Save**.

- **Query 7** (Read; `GET /api/customers/:id`). One customer's details. A family member gets the main account's phone and address, and the main account's name. The profile's other parts come from queries 10 to 12 in the same call.

  ```sql
  SELECT c.customer_id, c.name, c.main_account_id, m.name AS main_account_name,
         COALESCE(c.phone, m.phone) AS phone, COALESCE(c.address, m.address) AS address,
         c.date_registered
  FROM   customer c
  LEFT   JOIN customer m ON m.customer_id = c.main_account_id
  WHERE  c.customer_id = $1
  ```

- **Query 5** (Read; `POST /api/customers`). Checks that the main account exists before adding a family member to it.

  ```sql
  SELECT customer_id FROM customer WHERE customer_id = $1
  ```

- **Query 6** (Create; `POST /api/customers`). Adds a family member (sub account) with only a name. `trg_customer_rules` refuses a family member of a family member.

  ```sql
  INSERT INTO customer (main_account_id, name) VALUES ($1, $2) RETURNING customer_id
  ```

### 7.7 Customer profile (`/customers/<id>`)

**Purpose.** Everything about one customer on one page: details, family, orders and latest measurements.

**What the tailor can do.**

- **Edit**, **Record measurements** and **New order** at the top.
- The name, phone, address and registration date. A main account lists its family members with their number of orders, and **+ Add family member**; a family member links to the main account.
- Orders, newest first, with status, delivery date, payment and total.
- Latest measurements, one box per garment type with the date of its newest value and **Update**. Each measurement's name opens its history.

**Getting there and leaving.** A search result, a family link, or after saving a customer, recording measurements or booking an order. Leave through the buttons, links or menu.

**CRUD.** Read.

**SQL.** In the order they run:

- **Query 7** (Read): shown in 7.6.
- **Query 10** (Read; `GET /api/customers/:id`). A main account's family members (sub accounts), each with their number of orders. Empty for a family member, who can't have one (decision D11).

  ```sql
  SELECT s.customer_id, s.name,
         (SELECT count(*) FROM orders o WHERE o.customer_id = s.customer_id) AS order_count
  FROM   customer s
  WHERE  s.main_account_id = $1
  ORDER  BY s.name, s.customer_id
  ```

- **Query 11** (Read; `GET /api/customers/:id`). The customer's orders, newest first, with status, delivery date and payment.

  ```sql
  SELECT order_id, order_type, order_date, delivery_date, status, payment_status,
         total_price, number_of_garments
  FROM   orders
  WHERE  customer_id = $1
  ORDER  BY order_date DESC, order_id DESC
  ```

- **Query 12** (Read; `GET /api/customers/:id`). The latest value of each measurement (from the view `vw_latest_measurements`), grouped by garment type. Each group's date is the date of its newest value; each value keeps its own date.

  ```sql
  SELECT garment_type_id, type_name, max(date_recorded) AS date_recorded,
         json_agg(json_build_object(
                    'garment_measurement_id', garment_measurement_id,
                    'measurement_name', measurement_name,
                    'value', value, 'unit', unit, 'date_recorded', date_recorded)
                  ORDER BY garment_measurement_id) AS values
  FROM   vw_latest_measurements
  WHERE  customer_id = $1
  GROUP  BY garment_type_id, type_name
  ORDER  BY type_name, garment_type_id
  ```

### 7.8 Edit customer (`/customers/<id>/edit`)

**Purpose.** Corrects a customer's details.

**What the tailor can do.**

- The register form, filled in, with the same checks. A phone that another customer has is refused with a link to them.
- A family member has only **Name**; their phone and address are the main account's.
- If someone else saved a change to this customer after the form was opened, the save is refused and **Load the latest details** reloads the form, so no change is lost without the tailor seeing it.

**Getting there and leaving.** **Edit** on the profile. **Save** opens the profile; **Cancel** goes back to it.

**CRUD.** Read, Update.

**SQL.** Query 7 fills in the form. On **Save**, query 13 finds whether the customer is a family member: if so, query 15 changes the name; otherwise query 3 checks the phone and query 14 saves the details.

- **Query 7** (Read): shown in 7.6.
- **Query 13** (Read; `PUT /api/customers/:id`). Checks that the customer exists, and whether they are a main account or a family member, which decides the fields that can be edited.

  ```sql
  SELECT main_account_id FROM customer WHERE customer_id = $1
  ```

- **Query 15** (Update; `PUT /api/customers/:id`). Edits a family member's name, the only detail of their own (decision D11). `$3` is the name when the form was opened; if it changed meanwhile, the edit is refused (409).

  ```sql
  UPDATE customer SET name = $1 WHERE customer_id = $2 AND name = $3
  ```

- **Query 3** (Read): shown in 7.5.
- **Query 14** (Update; `PUT /api/customers/:id`). Edits a main account. `$5` to `$7` are the details as they were when the form was opened: if someone else changed them meanwhile, no row is updated and the edit is refused (409), so two edits at the same time can't silently undo each other. The customer id doesn't change, so orders, measurements and family members stay linked, and family members show the new phone and address.

  ```sql
  UPDATE customer SET name = $1, phone = $2, address = $3
  WHERE  customer_id = $4 AND name = $5 AND phone = $6 AND address = $7
  ```

### 7.9 Garment types (`/garment-types`)

**Purpose.** Lists the garments the shop makes, with how many measurements and design options each has.

**What the tailor can do.**

- Each type by name, for example "5 measurements · 6 options"; the name opens the type.
- **+ Add garment type** at the top.

**Getting there and leaving.** **Garment types** in the menu (under **More** on a phone).

**CRUD.** Read.

**SQL.** One query:

- **Query 16** (Read; `GET /api/garment-types`). Every garment type by name, with its number of measurements and options.

  ```sql
  SELECT gt.garment_type_id, gt.type_name,
         (SELECT count(*) FROM garment_measurement gm WHERE gm.garment_type_id = gt.garment_type_id) AS measurement_count,
         (SELECT count(*) FROM customization_option co WHERE co.garment_type_id = gt.garment_type_id) AS option_count
  FROM   garment_type gt
  ORDER  BY lower(gt.type_name), gt.garment_type_id
  ```

### 7.10 Add a garment type (`/garment-types/new`)

**Purpose.** Adds a garment type with its measurements and its design options, grouped by category (for example Collar: Band, Shirt).

**What the tailor can do.**

- **Name**, then at least one measurement, then optional categories, each with at least one option. Boxes are added and removed with **+ Add** and **Remove**.
- A missing name, no measurement, a measurement, option or category listed twice, or a category without a name or option is marked and nothing is sent. A type name already used is refused with a link to that type.

**Getting there and leaving.** **+ Add garment type** on Garment types. **Save** opens the new type; **Cancel** goes back.

**CRUD.** Create, Read.

**SQL.** Query 17 checks the name. Queries 18 to 20 then run in one transaction (query 2), once for the type and once for each measurement and option, so a type is saved whole or not at all.

- **Query 17** (Read; `POST /api/garment-types`, `PUT /api/garment-types/:id`). Finds another type that already has this name, ignoring capitals, so a duplicate is refused with a link to it. When adding, `$2` is 0, so every type counts; when editing, it is the type being edited. Run again if a save hits `uq_garment_type_name`, when two saves arrive at the same moment.

  ```sql
  SELECT garment_type_id, type_name FROM garment_type
  WHERE lower(btrim(type_name)) = lower($1) AND garment_type_id <> $2
  ```

- **Query 18** (Create; `POST /api/garment-types`). Adds the type. Queries 18 to 20 run in one transaction (query 2), so a type is never saved without its measurements and options.

  ```sql
  INSERT INTO garment_type (type_name) VALUES ($1) RETURNING garment_type_id
  ```

- **Query 19** (Create; `POST /api/garment-types`, `PUT /api/garment-types/:id`). Adds each measurement the type needs, once per measurement.

  ```sql
  INSERT INTO garment_measurement (garment_type_id, measurement_name) VALUES ($1, $2)
  ```

- **Query 20** (Create; `POST /api/garment-types`, `PUT /api/garment-types/:id`). Adds each design option with its category, once per option.

  ```sql
  INSERT INTO customization_option (garment_type_id, category, option_name) VALUES ($1, $2, $3)
  ```

### 7.11 Garment type (`/garment-types/<id>`)

**Purpose.** Shows one garment type: its measurements and its design options by category.

**What the tailor can do.**

- The measurements in the order they were added, and the options by category, or "No design options."
- **Edit** at the top.

**Getting there and leaving.** A name on Garment types, or after adding or editing a type. Leave through **Edit**, **← All garment types** or the menu.

**CRUD.** Read.

**SQL.** In the order they run:

- **Query 21** (Read; `GET /api/garment-types/:id`). One garment type, or 404.

  ```sql
  SELECT garment_type_id, type_name FROM garment_type WHERE garment_type_id = $1
  ```

- **Query 22** (Read; `GET /api/garment-types/:id`). The type's measurements, in the order they were added, each with how many recorded measurements use it (one in use can't be removed).

  ```sql
  SELECT gm.garment_measurement_id, gm.measurement_name,
         (SELECT count(*) FROM measurement m WHERE m.garment_measurement_id = gm.garment_measurement_id) AS uses
  FROM   garment_measurement gm
  WHERE  gm.garment_type_id = $1
  ORDER  BY gm.garment_measurement_id
  ```

- **Query 23** (Read; `GET /api/garment-types/:id`). The type's design options grouped by category, categories and options in the order they were added, each option with how many garments use it.

  ```sql
  SELECT co.category,
         json_agg(json_build_object('option_id', co.option_id, 'option_name', co.option_name,
                                    'uses', (SELECT count(*) FROM garment_customization gc
                                             WHERE gc.option_id = co.option_id))
                  ORDER BY co.option_id) AS options
  FROM   customization_option co
  WHERE  co.garment_type_id = $1
  GROUP  BY co.category
  ORDER  BY min(co.option_id)
  ```

### 7.12 Edit a garment type (`/garment-types/<id>/edit`)

**Purpose.** Renames a type, its measurements, categories and options, adds new ones, and removes ones nothing uses.

**What the tailor can do.**

- The add form, filled in. A measurement that recorded measurements use, or an option that garments use, has no **Remove**; a note says how often it is used.
- If someone else saved the type while the form was open, nothing is saved and **Load the latest details** reloads it.

**Getting there and leaving.** **Edit** on a garment type. **Save** opens the type; **Cancel** goes back to it.

**CRUD.** Create, Read, Update, Delete.

**SQL.** Queries 21 to 23 fill in the form. On **Save**, query 28 checks the type exists and query 17 the new name; the rest run in one transaction (query 2). Query 29 locks the type, so two edits of it run one after the other, and queries 30 and 31 read what is stored now: a difference from what the form was opened with means someone else changed it, and the use counts decide what may be removed. Then queries 32 and 33 remove what was left out, queries 34 to 36 rename what was renamed (through a placeholder name, so two names can be swapped), queries 19 and 20 add what is new, and query 37 renames the type.

- **Query 21** (Read): shown in 7.11.
- **Query 22** (Read): shown in 7.11.
- **Query 23** (Read): shown in 7.11.
- **Query 28** (Read; `PUT /api/garment-types/:id`). Answers 404 for an unknown type before anything else is checked.

  ```sql
  SELECT 1 FROM garment_type WHERE garment_type_id = $1
  ```

- **Query 17** (Read): shown in 7.10.
- **Query 29** (Read; `PUT /api/garment-types/:id`). Locks the type for the rest of the transaction, so two edits of the same type run one after the other. Queries 29 to 37 run in one transaction (query 2).

  ```sql
  SELECT type_name FROM garment_type WHERE garment_type_id = $1 FOR UPDATE
  ```

- **Query 30** (Read; `PUT /api/garment-types/:id`). The stored measurements, compared with the ones the form was opened with (a difference means someone else changed the type: 409), and the use counts that decide what may be removed.

  ```sql
  SELECT gm.garment_measurement_id, gm.measurement_name,
         (SELECT count(*) FROM measurement m WHERE m.garment_measurement_id = gm.garment_measurement_id) AS uses
  FROM   garment_measurement gm WHERE gm.garment_type_id = $1
  ```

- **Query 31** (Read; `PUT /api/garment-types/:id`). The same for the stored options.

  ```sql
  SELECT co.option_id, co.category, co.option_name,
         (SELECT count(*) FROM garment_customization gc WHERE gc.option_id = co.option_id) AS uses
  FROM   customization_option co WHERE co.garment_type_id = $1
  ```

- **Query 32** (Delete; `PUT /api/garment-types/:id`). Removes a measurement left out of the edit; only ones no recorded measurement uses (query 30).

  ```sql
  DELETE FROM garment_measurement WHERE garment_measurement_id = $1
  ```

- **Query 33** (Delete; `PUT /api/garment-types/:id`). Removes an option left out of the edit; only ones no garment uses (query 31).

  ```sql
  DELETE FROM customization_option WHERE option_id = $1
  ```

- **Query 34** (Update; `PUT /api/garment-types/:id`). Renames a measurement. Run twice per renamed row: first to a placeholder (`#` and its id), then to the new name, so swapping two names never clashes with `uq_gm_type_name` halfway. Records that use it show the new name, since they refer to it by id.

  ```sql
  UPDATE garment_measurement SET measurement_name = $1 WHERE garment_measurement_id = $2
  ```

- **Query 35** (Update; `PUT /api/garment-types/:id`). The placeholder step for a renamed option (see query 34).

  ```sql
  UPDATE customization_option SET option_name = $1 WHERE option_id = $2
  ```

- **Query 36** (Update; `PUT /api/garment-types/:id`). Gives a renamed option its new name, and its category's new name when the category was renamed. Garments that use it show the new names.

  ```sql
  UPDATE customization_option SET category = $1, option_name = $2 WHERE option_id = $3
  ```

- **Query 19** (Create): shown in 7.10.
- **Query 20** (Create): shown in 7.10.
- **Query 37** (Update; `PUT /api/garment-types/:id`). Renames the type, when its name changed. New measurements and options are added with queries 19 and 20 in the same transaction.

  ```sql
  UPDATE garment_type SET type_name = $1 WHERE garment_type_id = $2
  ```

### 7.13 Record and update measurements (`/customers/<id>/measurements/new`)

**Purpose.** Records a customer's measurements for one garment type, and later updates them. Every value is kept, so the history stays (section 4.2, R10).

**What the tailor can do.**

- **Garment type** shows only that type's measurements, each with its value and unit (inches or cm).
- Empty rows are skipped. A value that isn't a number, is 0 or less, is 1000 or more, or has more than 2 decimals is marked and nothing is sent.
- For a type the customer already has, each row starts with the latest value and its date, and only the values that changed are saved, each as a new record dated today.

**Getting there and leaving.** **Record measurements** or a box's **Update** on the profile, or **Update** on a measurement's history. **Save** opens the profile; **Cancel** goes back to it.

**CRUD.** Create, Read.

**SQL.** Queries 7 and 12 load the customer and their latest values, and queries 16 and 21 to 23 the garment types and their measurements. On **Save**, queries 41 and 42 check the customer and the type, and query 43 saves the whole set in one `CALL`.

- **Query 7** (Read): shown in 7.6.
- **Query 12** (Read): shown in 7.7.
- **Query 16** (Read): shown in 7.9.
- **Query 21** (Read): shown in 7.11.
- **Query 22** (Read): shown in 7.11.
- **Query 23** (Read): shown in 7.11.
- **Query 41** (Read; `POST /api/customers/:id/measurements`). Answers 404 for an unknown customer before anything else.

  ```sql
  SELECT 1 FROM customer WHERE customer_id = $1
  ```

- **Query 42** (Read; `POST /api/customers/:id/measurements`). The chosen garment type and its measurements (404 if there is no such type). Each value sent must be one of these, and each only once; the names are used in the error messages.

  ```sql
  SELECT gt.type_name, gm.garment_measurement_id, gm.measurement_name
  FROM   garment_type gt
  LEFT   JOIN garment_measurement gm ON gm.garment_type_id = gt.garment_type_id
  WHERE  gt.garment_type_id = $1
  ```

- **Query 43** (Create; `POST /api/customers/:id/measurements`). Saves the whole set in one call to the stored procedure (decision D13). `$2` is the list of filled-in values, each `{ garment_measurement_id, value, unit }`; the procedure adds one `measurement` row per value, dated today by the column's default, and returns how many it saved in `p_saved`. Earlier values stay as history; the profile (query 12) shows the newest. Updating measurements (US-4.2) is the same call with only the values that changed, so each change is a new row and the old ones are kept (decision D4).

  ```sql
  CALL sp_record_measurements($1, $2::jsonb, NULL)
  ```

### 7.14 Measurement history (`/customers/<id>/measurements/<measurement id>`)

**Purpose.** Shows every value recorded for one of a customer's measurements, so the tailor can see how it changed.

**What the tailor can do.**

- Newest first, each with its unit and date; the first is marked **Latest**.
- **Update Kurta measurements** opens the form with that type chosen.

**Getting there and leaving.** A measurement's name on the profile, or **History** on the update form. Leave through the customer link, **Update** or the menu.

**CRUD.** Read.

**SQL.** In the order they run:

- **Query 44** (Read; `GET /api/customers/:id/measurements/:measurementId`). The customer's name for the page, or 404.

  ```sql
  SELECT name FROM customer WHERE customer_id = $1
  ```

- **Query 45** (Read; `GET /api/customers/:id/measurements/:measurementId`). The measurement's name and its garment type, or 404.

  ```sql
  SELECT gm.measurement_name, gt.garment_type_id, gt.type_name
  FROM   garment_measurement gm
  JOIN   garment_type gt ON gt.garment_type_id = gm.garment_type_id
  WHERE  gm.garment_measurement_id = $1
  ```

- **Query 46** (Read; `GET /api/customers/:id/measurements/:measurementId`). Every value recorded for one of the customer's measurements, newest first. The order is the one `vw_latest_measurements` uses, so the first row is the value the profile shows.

  ```sql
  SELECT measurement_id, value, unit, date_recorded
  FROM   measurement
  WHERE  customer_id = $1 AND garment_measurement_id = $2
  ORDER  BY date_recorded DESC, measurement_id DESC
  ```

### 7.15 Workers (`/workers`)

**Purpose.** Finds a worker and shows how busy each one is.

**What the tailor can do.**

- One search box, "Name or phone number", with the same rule as for customers, and two filters: **Role** and **Availability**. The search and filters are kept in the address.
- Each worker shows their phone, role, how many garments they are working on now, and "Unavailable" for anyone not taking new work.

**Getting there and leaving.** **Workers** in the menu. A name opens the worker; **+ Add worker** opens Add a worker.

**CRUD.** Read.

**SQL.** Query 24, with `available=true`, also gives the list of workers to choose from on the Order screen.

- **Query 24** (Read; `GET /api/workers?q=&role=&available=`). Searches and filters workers, by name. `$1` is the digits of a phone search and `$2` a name search (only one is given; `%` and `_` typed are searched for as themselves); `$3` is the role and `$4` the availability. A parameter left as NULL doesn't filter, so with nothing given every worker is listed. `current_garments` counts the garments given to the worker that aren't completed, on orders that aren't delivered or cancelled.

  ```sql
  SELECT w.worker_id, w.name, w.phone, w.role, w.available,
         (SELECT count(*)
          FROM   garment g
          JOIN   fabric f ON f.fabric_id = g.fabric_id
          JOIN   orders o ON o.order_id = f.order_id
          WHERE  g.worker_id = w.worker_id
          AND    g.status <> 'completed'
          AND    o.status NOT IN ('delivered', 'cancelled')) AS current_garments
  FROM   worker w
  WHERE  ($1::text IS NULL OR w.phone LIKE '%' || $1 || '%')
  AND    ($2::text IS NULL OR w.name ILIKE '%' || $2 || '%')
  AND    ($3::text IS NULL OR w.role = $3)
  AND    ($4::boolean IS NULL OR w.available = $4)
  ORDER  BY lower(w.name), w.worker_id
  ```

### 7.16 Add a worker (`/workers/new`)

**Purpose.** Adds a cutter, stitcher, embroiderer or finisher.

**What the tailor can do.**

- **Name**, **Phone** and **Role**, all required, and **Available for new work**, ticked by default.
- A phone another worker has is refused with a link to that worker.

**Getting there and leaving.** **+ Add worker** on Workers. **Save** opens the list; **Cancel** goes back.

**CRUD.** Create, Read.

**SQL.** In the order they run:

- **Query 25** (Read; `POST /api/workers`, `PUT /api/workers/:id`). Finds the worker who already has this phone, so a duplicate is refused naming them. `$2` is the worker being edited, so keeping one's own phone is fine (0 when adding). Run again if the insert or update hits `uq_worker_phone`, when two saves arrive at the same moment.

  ```sql
  SELECT worker_id, name FROM worker WHERE phone = $1 AND worker_id <> $2
  ```

- **Query 26** (Create; `POST /api/workers`). Adds a worker. `available` is true unless the tailor unticks it.

  ```sql
  INSERT INTO worker (name, phone, role, available) VALUES ($1, $2, $3, $4) RETURNING worker_id
  ```

### 7.17 Worker (`/workers/<id>`)

**Purpose.** Shows one worker and the garments they are working on now.

**What the tailor can do.**

- Their phone, role and availability, with **Edit**.
- **Current garments**: garments given to them that aren't completed, on open orders, due first, each with its type, status, fabric, options and a link to its order.

**Getting there and leaving.** A name on Workers, or a worker's name on an order. Leave through **Edit**, an order link or the menu.

**CRUD.** Read.

**SQL.** In the order they run:

- **Query 27** (Read; `GET /api/workers/:id`). One worker, or 404.

  ```sql
  SELECT worker_id, name, phone, role, available FROM worker WHERE worker_id = $1
  ```

- **Query 38** (Read; `GET /api/workers/:id`). The garments the worker is working on now (the same rule as `current_garments` in query 24), each with its order, customer and delivery date, the ones due first at the top.

  ```sql
  SELECT d.garment_id, d.order_id, d.type_name, d.fabric_type, d.color, d.options, d.status,
         o.delivery_date, c.name AS customer_name
  FROM   vw_garment_details d
  JOIN   orders o   ON o.order_id = d.order_id
  JOIN   customer c ON c.customer_id = o.customer_id
  WHERE  d.worker_id = $1
  AND    d.status <> 'completed'
  AND    o.status NOT IN ('delivered', 'cancelled')
  ORDER  BY o.delivery_date, d.order_id, d.garment_id
  ```

### 7.18 Edit a worker (`/workers/<id>/edit`)

**Purpose.** Corrects a worker's details, or marks them unavailable for new work.

**What the tailor can do.**

- The add form, filled in, with the same checks. Unticking **Available for new work** for someone with current garments says they keep those garments but won't be offered new ones.
- If someone else changed the worker since the form was opened, the edit is refused and **Load the latest details** reloads it.

**Getting there and leaving.** **Edit** on the worker's page. **Save** opens the worker; **Cancel** goes back.

**CRUD.** Read, Update.

**SQL.** Queries 27 and 38 fill in the form. On **Save**, query 39 checks the worker exists, query 25 the phone, and query 40 saves.

- **Query 27** (Read): shown in 7.17.
- **Query 38** (Read): shown in 7.17.
- **Query 39** (Read; `PUT /api/workers/:id`). Answers 404 for an unknown worker before anything else.

  ```sql
  SELECT 1 FROM worker WHERE worker_id = $1
  ```

- **Query 25** (Read): shown in 7.16.
- **Query 40** (Update; `PUT /api/workers/:id`). Edits a worker, including marking them unavailable. `$6` to `$9` are the details when the form was opened: if someone else changed the worker since, no row matches and the edit is refused. Their garments keep their `worker_id`, so they stay assigned; `trg_garment_rules` refuses new work for an unavailable worker.

  ```sql
  UPDATE worker SET name = $1, phone = $2, role = $3, available = $4
  WHERE  worker_id = $5 AND name = $6 AND phone = $7 AND role = $8 AND available = $9
  ```

### 7.19 Orders (`/orders`)

**Purpose.** Finds any order: the open ones by delivery date, or any order by number, phone or name.

**What the tailor can do.**

- One search box, "Order number, phone number or name". Digits find that order number first, then orders whose phone has them; anything else searches customer names.
- Three filters, applied as soon as one is chosen: **Status** (open orders by default, all orders, or one status), **Payment** and **Delivery** (due today, due in the next 7 days, overdue). They are kept in the address, so Home's tiles open this screen already filtered.
- Each order shows its status, the customer and phone, the delivery date and how far away it is, the number of garments, the price and the payment. An overdue order has a red edge, an **Overdue** badge and its days overdue in red.

**Getting there and leaving.** **Orders** in the menu, or a tile on Home. An order number opens the order; **Upcoming deliveries** and **+ New order** open those screens.

**CRUD.** Read.

**SQL.** Every filter is a parameter, and one left blank (NULL) matches everything, so one query serves every combination.

- **Query 50** (Read; `GET /api/orders`). The order list. `$1` is `open` (the default: not delivered or cancelled), `all`, or one status. `$2` is the payment, `$3` the delivery (`today`, `week` for today and the next 7 days, the same days as `vw_upcoming_orders`, or `overdue`), each `NULL` for any. `$4` is the digits typed, which match an order number or part of a phone, `$5` part of a name with `%` and `_` escaped; at most one of them is set. A family member's order shows, and is found by, the family's phone. Open orders come first, by delivery date, and the order whose number was typed comes before them. The database works out the days left and whether the order is overdue.

  ```sql
  SELECT o.order_id, o.order_type, o.original_order_id,
         o.customer_id, c.name AS customer_name, COALESCE(c.phone, m.phone) AS phone,
         c.main_account_id, m.name AS main_account_name,
         o.order_date, o.delivery_date, o.delivery_date - CURRENT_DATE AS days_left,
         (o.delivery_date < CURRENT_DATE AND o.status NOT IN ('delivered', 'cancelled')) AS overdue,
         o.number_of_garments, o.total_price, o.status, o.payment_status
  FROM   orders o
  JOIN   customer c      ON c.customer_id = o.customer_id
  LEFT   JOIN customer m ON m.customer_id = c.main_account_id
  WHERE  ($1 = 'all' OR o.status = $1
          OR ($1 = 'open' AND o.status NOT IN ('delivered', 'cancelled')))
  AND    ($2::text IS NULL OR o.payment_status = $2)
  AND    ($3::text IS NULL
          OR ($3 = 'today'   AND o.delivery_date = CURRENT_DATE)
          OR ($3 = 'week'    AND o.delivery_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 7)
          OR ($3 = 'overdue' AND o.delivery_date < CURRENT_DATE
                             AND o.status NOT IN ('delivered', 'cancelled')))
  AND    ($4::text IS NULL OR o.order_id::text = $4 OR COALESCE(c.phone, m.phone) LIKE '%' || $4 || '%')
  AND    ($5::text IS NULL OR c.name ILIKE '%' || $5 || '%')
  ORDER  BY (o.order_id::text IS NOT DISTINCT FROM $4) DESC,
           (o.status NOT IN ('delivered', 'cancelled')) DESC,
           o.delivery_date, o.order_id
  ```

### 7.20 Upcoming deliveries (`/orders/upcoming`)

**Purpose.** Lists the open orders due in the next 7 days, and the overdue ones, so work is finished on time.

**What the tailor can do.**

- "8 orders to deliver, 3 of them overdue", then three groups, each soonest first: **Overdue**, **Due today** and **Due in the next 7 days**.
- Each order is shown as on Orders. With nothing due: "Nothing due in the next 7 days".

**Getting there and leaving.** **Upcoming deliveries** on Orders, or **See all** on Home. An order number opens the order.

**CRUD.** Read.

**SQL.** Query 56 reads the view `vw_upcoming_orders` (section 5.4).

- **Query 56** (Read): shown in 7.3.

### 7.21 Order (`/orders/<id>`)

**Purpose.** Everything about one order, and every change that can be made to it. The API also says which actions the order allows and why the others are refused, so each button appears only when it is allowed.

**What the tailor can do.**

- The customer, phone and address, the dates and how far away the delivery is, the price and the payment; the fabrics; each garment with its status, fabric, options, worker and notes; and, on a delivered order, its alterations.
- **Change payment** (Unpaid, Advance paid, Paid), on an open order.
- **Edit date and price**, on an open order.
- **Cancel order**, on a booked order only, after "Cancel order 5? A cancelled order can no longer be changed."
- **Mark as delivered**, on a ready and paid order, after a question; otherwise a note says what is missing.
- For each garment of an open order: **Assign worker** or **Change worker** (available workers only), **Change status** once it has a worker, and **Remove** while work on it hasn't started (never the order's last garment).
- **+ New alteration**, on a delivered order.

**Getting there and leaving.** An order number on Orders, Upcoming deliveries, Home, a worker's page or an order's alterations, or **Alteration of Order …** on an alteration. Leave through the links or the menu.

**CRUD.** Read, Update, Delete.

**SQL.** Queries 51 to 54 load the order. Change payment runs query 57; Edit date and price query 61; Cancel order and Mark as delivered query 58, with queries 59 and 60 first when delivering. The worker list is query 24 with `available=true`; Assign worker runs queries 62 and 63, and Change status queries 64 and 65. Remove runs queries 66 to 68 in one transaction (query 2). The triggers in section 5.5 have the last word on every change, and their messages are shown on this screen as they are.

- **Query 51** (Read; `GET /api/orders/:id`). The order and its customer, or 404. A family member's order has the family's phone and address. The database works out the days left and whether it is overdue. With the order's status, payment and garments (query 53), the API also works out which actions the order allows, by the same rules as `trg_orders_rules`.

  ```sql
  SELECT o.order_id, o.order_type, o.original_order_id,
         o.customer_id, c.name AS customer_name, c.main_account_id, m.name AS main_account_name,
         COALESCE(c.phone, m.phone) AS phone, COALESCE(c.address, m.address) AS address,
         o.order_date, o.delivery_date, o.delivery_date - CURRENT_DATE AS days_left,
         (o.delivery_date < CURRENT_DATE AND o.status NOT IN ('delivered', 'cancelled')) AS overdue,
         o.number_of_garments, o.total_price, o.status, o.payment_status
  FROM   orders o
  JOIN   customer c      ON c.customer_id = o.customer_id
  LEFT   JOIN customer m ON m.customer_id = c.main_account_id
  WHERE  o.order_id = $1
  ```

- **Query 52** (Read; `GET /api/orders/:id`). The order's fabrics, in the order they were added.

  ```sql
  SELECT fabric_id, fabric_type, color FROM fabric WHERE order_id = $1 ORDER BY fabric_id
  ```

- **Query 53** (Read; `GET /api/orders/:id`). Each garment of the order with its type, fabric, worker and design options (`"Collar: Band, Cuff: Round"`), from the view.

  ```sql
  SELECT garment_id, garment_type_id, type_name, fabric_id, fabric_type, color,
         worker_id, worker_name, worker_role, status, notes, options
  FROM   vw_garment_details
  WHERE  order_id = $1
  ORDER  BY garment_id
  ```

- **Query 54** (Read; `GET /api/orders/:id`). The alterations made to this order, oldest first.

  ```sql
  SELECT order_id, order_date, delivery_date, status
  FROM   orders
  WHERE  original_order_id = $1
  ORDER  BY order_id
  ```

- **Query 57** (Update; `PATCH /api/orders/:id`). Sets an open order's payment to `unpaid`, `advance` or `paid` (`$1`, checked first). No row means there is no such order (404). `trg_orders_rules` refuses any change to a delivered or cancelled order with "Order 9 is delivered, so it can no longer be changed." (409). The order's status doesn't change; once a ready order is paid, it can be delivered.

  ```sql
  UPDATE orders SET payment_status = $1 WHERE order_id = $2 RETURNING order_id, payment_status
  ```

- **Query 61** (Update; `PATCH /api/orders/:id`). Changes an open order's delivery date (`$1`) and/or price (`$2`), each checked first as on New order; one left out (NULL) is kept. `chk_orders_dates` refuses a delivery date before the order date ("The delivery date must be on or after the order date.", 400), and `trg_orders_rules` refuses a delivered or cancelled order ("Order 9 is delivered, so it can no longer be changed.", 409). No row means there is no such order (404). The days left and overdue are worked out again wherever the order is shown.

  ```sql
  UPDATE orders
  SET    delivery_date = COALESCE($1::date, delivery_date),
         total_price   = COALESCE($2::numeric, total_price)
  WHERE  order_id = $3
  RETURNING order_id, order_date, delivery_date, total_price
  ```

- **Query 58** (Update; `PATCH /api/orders/:id`). Cancels or delivers an order when the body is `{ "status": "cancelled" }` or `{ "status": "delivered" }` (`$1`; any other status is refused first with 400, and so is sending a status and a payment together). Delivering is checked first with queries 59 and 60. No row means there is no such order (404). `trg_orders_rules` allows it only from `booked`: once cutting has started it refuses with "Order 9 can't be cancelled because cutting has already started.", a delivery before the order is ready and paid with "Order 9 can't be delivered until every garment is completed." or "… until the payment is marked as paid.", and a delivered or cancelled order with "Order 9 is cancelled, so it can no longer be changed." (all 409). The payment doesn't change. A cancelled or delivered order leaves the open orders and the upcoming deliveries, and all of a delivered order's garments are handed over with it.

  ```sql
  UPDATE orders SET status = $1 WHERE order_id = $2 RETURNING order_id, status
  ```

- **Query 59** (Read; `PATCH /api/orders/:id`). Reads the order before delivering it, to say everything that's missing. No row means there is no such order (404).

  ```sql
  SELECT order_id, status, payment_status FROM orders WHERE order_id = $1
  ```

- **Query 60** (Read; `PATCH /api/orders/:id`). The order's garment statuses, so a refusal says how many aren't completed yet, as the order page does: "Order 9 can't be delivered yet: 1 of 3 garments is not completed yet, and the payment isn't marked as paid." (409). The trigger still has the last word.

  ```sql
  SELECT status FROM vw_garment_details WHERE order_id = $1
  ```

- **Query 24** (Read): shown in 7.15.
- **Query 62** (Read; `PATCH /api/garments/:id`). The worker the garment is being given to, or 404 "Worker not found."; their name and role go in the reply, for the page's notice. The list to choose from is query 24 with `available=true`, so only available workers are offered.

  ```sql
  SELECT worker_id, name, role FROM worker WHERE worker_id = $1
  ```

- **Query 63** (Update; `PATCH /api/garments/:id`). Gives the garment to the worker. A garment has one worker, so this replaces the one it had; the work carries on at the status it was at. `trg_garment_rules` refuses a worker marked unavailable ("This worker is marked as unavailable and can't be given new work.", 409; someone who already has the garment keeps it) and the garments of a delivered or cancelled order ("Order 9 is delivered, so its garments can no longer be changed.", 409). No row means there is no such garment (404).

  ```sql
  UPDATE garment SET worker_id = $1 WHERE garment_id = $2 RETURNING garment_id, status
  ```

- **Query 64** (Update; `PATCH /api/garments/:id`). Changes a garment's status to any of the four, so a mistake can be put right. `trg_garment_rules` refuses work without a worker ("Assign a worker to garment 25 before starting work on it.", 409) and the garments of a delivered or cancelled order ("Order 9 is delivered, so its garments can no longer be changed.", 409). `trg_garment_sync_order` then moves the order to the status its garments imply (`fn_derive_order_status`): booked, cutting, stitching, or ready once every garment is completed. No row means there is no such garment (404).

  ```sql
  UPDATE garment SET status = $1 WHERE garment_id = $2 RETURNING garment_id, status, fabric_id
  ```

- **Query 65** (Read; `PATCH /api/garments/:id`). The order's status after the change (the trigger has already moved it), so the page can say "Order 13 is now Ready."

  ```sql
  SELECT o.order_id, o.status FROM orders o JOIN fabric f ON f.order_id = o.order_id WHERE f.fabric_id = $1
  ```

- **Query 66** (Delete; `DELETE /api/garments/:id`). Removes a garment, in one transaction with queries 67 and 68; its chosen options go with it (`ON DELETE CASCADE`). `trg_garment_delete_rules` refuses a garment whose work has started ("Garment 7 can't be removed because work on it has already started."), the order's last garment ("An order needs at least one garment. Cancel order 10 instead."), and the garments of a delivered or cancelled order (all 409). `trg_garment_sync_order` then recounts the order's garments and moves its status; the price is kept. No row means there is no such garment (404).

  ```sql
  DELETE FROM garment g USING fabric f
  WHERE  g.garment_id = $1 AND f.fabric_id = g.fabric_id
  RETURNING g.garment_id, g.fabric_id, f.order_id
  ```

- **Query 67** (Delete; `DELETE /api/garments/:id`). Removes the garment's fabric too if no other garment is made from it, since every fabric must be used by a garment (`trg_fabric_has_garment`, checked when the transaction commits).

  ```sql
  DELETE FROM fabric
  WHERE  fabric_id = $1 AND NOT EXISTS (SELECT 1 FROM garment WHERE fabric_id = $1)
  RETURNING fabric_id
  ```

- **Query 68** (Read; `DELETE /api/garments/:id`). The order after the removal, so the page can say "Order 5 now has 3 garments." and, if its status moved, what it is now.

  ```sql
  SELECT status, number_of_garments FROM orders WHERE order_id = $1
  ```

### 7.22 New order: choose the customer (`/orders/new`)

**Purpose.** Asks who the order is for before the form opens. Each family member gets their own order (decision D11).

**What the tailor can do.**

- One search box, "Find the customer by phone number or name", with the same rules as on Customers. Each person found opens the order form for them.
- With no match: "No customer found" and **+ Register new customer**.

**Getting there and leaving.** **+ New order** on Orders or Home, or **Choose another customer** on the form.

**CRUD.** Read.

**SQL.** In the order they run:

- **Query 8** (Read): shown in 7.4.
- **Query 9** (Read): shown in 7.4.

### 7.23 New order (`/orders/new?customer=<id>`)

**Purpose.** Books an order: its fabrics, its garments with their design options, the dates, the price and the payment, all in one step.

**What the tailor can do.**

- **Fabrics**, each with a type and colour, and **Garments**, each with a garment type, one of the fabrics, at most one option per design category, and notes. Under each garment, the customer's latest measurements for that type, or a warning that there are none yet.
- **Order date** (today to start with), **Delivery date**, **Price (Rs)** and **Payment**.
- **Book order** checks everything first, with the API's messages, and books the order in one request; a second click books nothing more.

**Getting there and leaving.** **New order** on the profile, or a person chosen on the previous screen. **Book order** opens the profile, which says "Order 12 booked."; **Cancel** books nothing.

**CRUD.** Create, Read.

**SQL.** Queries 7 and 10 to 12 load the customer and their measurements, and queries 16 and 21 to 23 the garment types and options. **Book order** runs queries 47 and 48 to check the customer and the chosen types and options, then query 49, one `CALL` to `sp_create_order` (section 5.6), which saves the order, fabrics, garments and options together or not at all.

- **Query 7** (Read): shown in 7.6.
- **Query 10** (Read): shown in 7.7.
- **Query 11** (Read): shown in 7.7.
- **Query 12** (Read): shown in 7.7.
- **Query 16** (Read): shown in 7.9.
- **Query 21** (Read): shown in 7.11.
- **Query 22** (Read): shown in 7.11.
- **Query 23** (Read): shown in 7.11.
- **Query 47** (Read; `POST /api/orders`). Answers 404 for an unknown customer before anything else. The customer can be a main account or a family member, who gets an order of their own (decision D11).

  ```sql
  SELECT 1 FROM customer WHERE customer_id = $1
  ```

- **Query 48** (Read; `POST /api/orders`). The garment types the order uses, each with its design options. `$1` is the list of type ids. A type that isn't there gets a 404; each garment's options must be its type's own, each once, and at most one per category. The names are used in the error messages.

  ```sql
  SELECT gt.garment_type_id, gt.type_name, co.option_id, co.category, co.option_name
  FROM   garment_type gt
  LEFT   JOIN customization_option co ON co.garment_type_id = gt.garment_type_id
  WHERE  gt.garment_type_id = ANY($1::int[])
  ```

- **Query 49** (Create; `POST /api/orders`). Books the whole order in one call to the stored procedure (decision D13): the order, its fabrics (`$8`, each `{ fabric_type, color }`), its garments and each garment's options (`$9`, each `{ garment_type_id, fabric_index, option_ids, notes }`). `$2` is `new`, or `alteration` with `$3` the original order (`NULL` for a new order). `$4` is the order date, or `NULL` for today. The procedure returns the new id in `p_order_id`. The order starts as `booked` with its garments counted (`trg_orders_rules`, `trg_garment_sync_order`); an alteration has its own dates, price and payment, and `trg_orders_rules` refuses one whose original isn't a delivered order of the same customer. If any rule is broken, nothing is saved.

  ```sql
  CALL sp_create_order($1::int, $2::varchar, $3::int, $4::date, $5::date, $6::numeric, $7::varchar, $8::jsonb, $9::jsonb, NULL)
  ```

### 7.24 New alteration (`/orders/new?customer=<id>&original=<order id>`)

**Purpose.** Books an alteration of a delivered order: a new order of its own, with its own dates, price and payment, linked to the original.

**What the tailor can do.**

- The New order form, titled "New alteration", with the customer and the original order fixed.
- If the original isn't a delivered order of this customer, the page says why ("Only delivered orders can be altered. Order 3 is still stitching.") and shows no form.

**Getting there and leaving.** **+ New alteration** on a delivered order. **Book alteration** opens the profile; the original order then lists it under Alterations. **Cancel** goes back to the original.

**CRUD.** Create, Read.

**SQL.** As New order, plus queries 51 to 54, which load the original order and whether it can be altered, and query 55, which checks the original again when booking.

- **Query 7** (Read): shown in 7.6.
- **Query 10** (Read): shown in 7.7.
- **Query 11** (Read): shown in 7.7.
- **Query 12** (Read): shown in 7.7.
- **Query 51** (Read): shown in 7.21.
- **Query 52** (Read): shown in 7.21.
- **Query 53** (Read): shown in 7.21.
- **Query 54** (Read): shown in 7.21.
- **Query 16** (Read): shown in 7.9.
- **Query 21** (Read): shown in 7.11.
- **Query 22** (Read): shown in 7.11.
- **Query 23** (Read): shown in 7.11.
- **Query 47** (Read): shown in 7.23.
- **Query 55** (Read; `POST /api/orders`). The original order of an alteration: 404 if there is none, and refused (409) unless it is a delivered order of the same customer. The reasons read as on the order page ("Only delivered orders can be altered. Order 9 was cancelled."); `trg_orders_rules` checks the same again when the order is saved (query 49).

  ```sql
  SELECT customer_id, status FROM orders WHERE order_id = $1
  ```

- **Query 48** (Read): shown in 7.23.
- **Query 49** (Create): shown in 7.23.

### 7.25 Page not found (any other address)

**Purpose.** Tells the tailor that an address doesn't exist, instead of showing a blank page.

**What the tailor can do.**

- "There's no page at this address. The link may be old, or the address may have a typo." and **Go to Home**.

**Getting there and leaving.** An old link or a typo. Leave with **Go to Home** or the menu.

**CRUD.** None.

**SQL.** This screen runs no SQL.

### 7.26 Every query is covered

All 69 queries the API runs appear above, each with its purpose, its CRUD type and the SQL as it is in the code. `server/test/report-sql.test.js` checks on every run that each SQL statement in `server/src` is in this section, so the report can't fall behind the code. SQL that only the tests run (rebuilding the test database, and a few temporary triggers that prove a rule) is not part of the app and is listed separately in `docs/sql-queries.md`.

## 8. Team contributions

*To be written in US-9.7, from the card owners and the Git history, and confirmed by both members.*
