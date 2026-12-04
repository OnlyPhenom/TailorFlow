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
| R5 | A fabric **is made into** garments | 1 : N | Every fabric is used by at least one garment: mandatory (see the note below). Every garment is made from exactly one fabric: mandatory | `garment.fabric_id` |
| R6 | A garment type **classifies** garments | 1 : N | A type may have no garments yet: optional. Every garment has exactly one type: mandatory | `garment.garment_type_id` |
| R7 | A worker **works on** garments | 1 : N | A worker may have no garments: optional. A garment has no worker until one is assigned: optional | `garment.worker_id` |
| R8 | A garment type **needs** garment measurements | 1 : N | A type may have no measurements yet: optional. Every measurement field belongs to exactly one type: mandatory | `garment_measurement.garment_type_id` |
| R9 | A garment type **offers** customization options | 1 : N | A type may offer no options: optional. Every option belongs to exactly one type: mandatory | `customization_option.garment_type_id` |
| R10 | A customer **is measured for** garment measurements (*Measurement*) | M : N | A customer may have no measurements yet: optional. A measurement field may not have been taken for anyone yet: optional | Table `measurement` |
| R11 | A garment **has chosen** customization options (*Garment customization*) | M : N | A garment may have no options: optional. An option may not have been chosen for any garment yet: optional | Table `garment_customization` |

Rules the diagram can't show, which triggers and procedures enforce:

- **R1:** sub accounts go one level deep only. A family member can't have family members of its own.
- **R4 and R5:** an order always has at least one garment. A garment reaches its order through its fabric (Order 1–N Fabric 1–N Garment).
- **R10, *Measurement*:** each row holds one value with its unit (`in` or `cm`) and the date it was taken. Taking a measurement again adds a new dated row, so the history is kept, and the screens show the latest value.
- **R11, *Garment customization*:** an option must be offered for the garment's own type, and a garment has at most one option per category (a collar is Band or Shirt, not both).
- **Delivered and cancelled orders are locked:** their fabrics, garments and chosen options can no longer change.

**Note on R5.** The business rule is that every fabric is used by at least one garment. `sp_create_order` enforces it when an order is created, but nothing stops a later change from leaving a fabric with no garment: removing the fabric's last garment while the order still has others, or adding a fabric to an open order on its own. The diagram shows the rule as the business needs it.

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

*To be written in US-9.4: the relational schema diagram, the 3NF check table by table, the DDL with every named constraint, each stored procedure, trigger and view, and the sample data.*

## 6. Application design and flow

*To be written in US-9.5: the framework and how it connects to PostgreSQL (React → Express → `pg` pool → PostgreSQL), the wireframes, and a flow diagram of the main user journeys.*

## 7. Screens and SQL queries

*To be written in US-9.6, from `docs/screens.md` and `docs/sql-queries.md`: every screen, every SQL query with its purpose, and the CRUD operations of each screen.*

## 8. Team contributions

*To be written in US-9.7, from the card owners and the Git history, and confirmed by both members.*
