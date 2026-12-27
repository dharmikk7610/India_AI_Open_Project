# Architecture

Tomato is a food delivery backend with a React web app, designed for about 50,000 orders a day in one city. Its hardest problem is rider dispatch: many orders become ready at once, riders move, and any message can arrive twice, late or not at all.

The design follows from four rules that must always hold:

1. An order never has two riders.
2. A rider never carries more orders than their capacity.
3. An expired offer can never be accepted.
4. A retry or a repeated event never has a second effect.

Contents: [Diagram](#diagram) · [Dispatch flow](#dispatch-flow) · [Data model](#data-model) · [Failure handling](#failure-handling) · [Trade-offs](#trade-offs) · [Scaling and limits](#scaling-and-limits)

## Diagram

One Spring Boot application with one package per business area. PostgreSQL is the source of truth.

```mermaid
flowchart TB
  C[Customer] & R[Restaurant] & D[Rider] & A[Admin] --> WEB[React web app]
  WEB -- HTTPS, JWT --> API
  P[Payment provider, simulated] -- signed webhook --> API
  subgraph APP[Spring Boot modular monolith]
    API[REST API and security] --> ORD[Orders and payments]
    API --> OFF[Offers and assignment]
    API --> LOC[Rider location]
    API --> AI[AI support, read-only, OpenRouter optional]
    TRK[Live tracking, SSE]
    PUB[Outbox publisher]
    WRK[Dispatch worker]
  end
  ORD -- change and event in one transaction --> PG[(PostgreSQL)]
  OFF -- row locks --> PG
  PG -- due events --> PUB
  PUB -- confirmed by the broker --> MQ[[RabbitMQ]]
  MQ -- at least once --> WRK
  WRK -- nearest riders --> RD[(Redis)]
  WRK -- offer --> PG
  LOC -- position, heartbeat --> RD
  RD -- pub/sub --> TRK
  TRK -- events --> WEB
```

| Part | Holds or does | If it fails |
|---|---|---|
| PostgreSQL | Orders, payments, offers, assignments, events | Requests get 503; nothing is confirmed without being saved |
| Redis | Live positions, heartbeats, rate limits, tracking messages | Ordering works; tracking, dispatch and accepting offers pause |
| RabbitMQ | Dispatch and notification queues, each with a dead-letter queue | Events wait in the outbox table |
| OpenRouter | Wording of support answers | The answer is built from order data without a model |

The hosted demo runs the web app on Vercel and one backend instance on Railway, with Neon, Upstash and CloudAMQP. Locally, Docker Compose runs everything. See the [deployment architecture](docs/PROJECT_OVERVIEW.md#deployment-architecture).

## Dispatch flow

```mermaid
sequenceDiagram
  participant R as Restaurant
  participant API
  participant PG as PostgreSQL
  participant MQ as RabbitMQ
  participant W as Worker
  participant RD as Redis
  participant D as Rider
  R->>API: order is READY
  API->>PG: status + outbox event, one transaction
  API-->>R: 200, without waiting for a rider
  PG->>MQ: outbox publisher
  MQ->>W: dispatch.order-ready
  W->>RD: nearest riders with a fresh heartbeat
  W->>PG: lock order and rider, insert offer + timeout event
  D->>API: accept
  API->>PG: lock order, rider, offer
  API->>PG: check deadline and capacity, assign
  API-->>D: 200, or 409 with a reason
```

- **No answer within 30 seconds, or a rejection:** the next rider is asked. A rider gets each order at most once.
- **Nobody free:** the search repeats with growing pauses (1 to 15 seconds) and a radius growing from 3 to 12 km. After 25 failed searches, the order is marked `FAILED`, and an admin can restart the search.
- **Deadlocks:** every transaction locks in the same sequence (order, rider, offer) and touches one order and at most one rider.

[Phase 1](docs/PHASE_1_IMPLEMENTATION.md#dispatch-through-rabbitmq) has the details and every error code.

## Data model

```mermaid
erDiagram
  users ||--o| customers : "is"
  users ||--o| restaurants : "is"
  users ||--o| riders : "is"
  restaurants ||--o{ menu_items : "sells"
  customers ||--o{ orders : "places"
  restaurants ||--o{ orders : "receives"
  orders ||--|{ order_items : "contains"
  menu_items |o--o{ order_items : "ordered as"
  orders ||--|| payments : "paid by"
  orders ||--o{ order_status_history : "records"
  orders ||--o| order_ratings : "rated by"
  orders ||--o{ dispatch_attempts : "logs"
  orders ||--o{ rider_offers : "offered in"
  riders ||--o{ rider_offers : "gets"
  rider_offers ||--o| rider_assignments : "becomes"
  orders {
    uuid id PK
    uuid customer_id FK
    uuid restaurant_id FK
    text status
    decimal total
    text idempotency_key
    text dispatch_status
    int dispatch_misses
    timestamp ready_at
  }
  riders {
    uuid id PK
    int capacity
    int active_load
    text availability_status
    timestamp last_seen_at
  }
  rider_offers {
    uuid id PK
    uuid order_id FK
    uuid rider_id FK
    text status
    timestamp expires_at
  }
  rider_assignments {
    uuid id PK
    uuid order_id FK
    uuid rider_id FK
    uuid offer_id FK
    text status
  }
  payments {
    uuid id PK
    uuid order_id FK
    decimal amount
    text status
  }
```

Three more tables support the flow:

| Table | Purpose |
|---|---|
| `outbox_events` | Events waiting for RabbitMQ. `available_at` can lie in the future, which gives offer timeouts and retries that survive a restart |
| `webhook_events` | One row per payment event ID, so a repeated event is recognised |
| `notifications` | Messages to users. The ID is the event ID, so a repeated delivery adds no second message |

### Rules enforced by the database

These hold even if the application code has a bug:

| Rule | Enforced by |
|---|---|
| One rider per order | Partial unique index `ux_assignment_one_per_order`, ignoring cancelled assignments |
| One open and one accepted offer per order | Partial unique indexes on `rider_offers` |
| An order is offered to a rider once | Unique `(order_id, rider_id)` |
| Load within capacity | Check `active_load <= capacity` |
| No duplicate order from a retry | Unique `(customer_id, idempotency_key)` |
| A payment event counts once | Unique `provider_event_id` |

### States

- **Order:** `PLACED → ACCEPTED → READY → PICKED_UP → DELIVERED`, or `CANCELLED` before pickup
- **Dispatch of an order:** `NONE`, `SEARCHING`, `ASSIGNED`, `FAILED`
- **Offer:** `PENDING`, then `ACCEPTED`, `REJECTED`, `EXPIRED` or `CANCELLED`

### Data in Redis

| Key | Type | Content |
|---|---|---|
| `riders:geo` | GEO set | Position of every online rider |
| `riders:heartbeat` | Sorted set | Time of each rider's last position; older than 60 seconds means offline |
| `rider:loc:<id>` | Hash | Latest position, heading and speed |
| `dispatch:lease:<order>` | String, 5 seconds | Keeps two workers from searching for the same order |
| `ratelimit:…` | Counter, 60 seconds | Login, registration and support limits |

Nothing in Redis is the only copy of business data. After a loss, the next positions of the riders rebuild it.

The full schema is in [db/migration](src/main/resources/db/migration).

## Failure handling

| Failure | What protects the order |
|---|---|
| Application stops after saving `READY` | The event is in the outbox and is sent after the restart |
| RabbitMQ is down | Events stay in the outbox until the broker confirms them |
| A message arrives twice | The worker looks at the current state of the order, not at the message |
| Two workers handle one order | The row lock lets one continue; the other then sees the open offer |
| Two acceptances at the same moment | The second waits for the lock and gets `409` |
| Acceptance after the deadline | The deadline is checked after the locks are held, so it gets `409 OFFER_EXPIRED` |
| A message keeps failing | It goes to the dead-letter queue, and a check every 10 seconds requeues stalled orders |
| A payment webhook is forged or replayed | HMAC-SHA256 signature, a five-minute time limit and the unique event ID |

## Trade-offs

| Decision | Gained | Given up |
|---|---|---|
| **Modular monolith** instead of microservices | An order, its payment and its assignment change in one transaction; one service to run | Modules cannot be deployed or scaled separately |
| **Row locks in PostgreSQL** instead of a Redis lock | Correct even when Redis fails or a lock expires too early | Every offer and acceptance is a database transaction, so the database limits the throughput |
| **Outbox table** instead of publishing directly | No event is lost between the database and RabbitMQ | Regular polling, and a delay of up to 0.1 seconds locally and 1 second in production |
| **At-least-once messages** with repeatable workers | Simple and safe recovery | Each worker must check the current state first |
| **Positions only in Redis** | No database write per position: 1,000 riders would otherwise cause 200 a second | No route history, and a Redis failure pauses dispatch |
| **One offer at a time** instead of asking several riders | Simple and fair, with no race between riders | An ignored offer delays the order by the full 30 seconds |
| **Nearest free rider** instead of optimising all orders together | Quick and easy to explain | Not always the best result for the whole city; no batching of routes |
| **Server-Sent Events** instead of WebSockets | Plain HTTP, and reconnecting with `Last-Event-ID` | One direction only; riders send positions with normal requests |
| **Straight-line ETA** instead of a routing service | No cost and no outside dependency | Ignores roads and traffic |
| **Stateless JWT** | No session lookup, works with several instances | A token cannot be revoked before it expires after two hours |
| **AI with read-only tools** | No prompt can change an order or reach another customer's data | The assistant cannot act, for example cancel an order |

## Scaling and limits

**Prepared for several instances:** the API keeps no sessions, workers share the queue, the outbox publisher skips rows that another instance holds, and Redis sends tracking updates to every instance. This has not been tested with more than one instance.

**Measured, on one laptop:** 100 riders and 300 orders in 2 minutes, with no double assignment and no rider over capacity. The [README](README.md#performance-and-reliability) has the timings. A full day of 50,000 orders has not been load-tested, and there is no load result for the hosted demo.

**What would probably limit growth first:**

1. Database connections and round trips. Next steps: a larger pool, reading reports from a replica, and archiving old orders.
2. The size of one Redis GEO set. Next step: one set per city or zone.
3. Offers made one after the other at busy times. Next step: assigning orders of the same area in small batches.

**Single points of failure in the hosted demo:** one backend instance and free plans without guaranteed availability. The README lists all [known limitations](README.md#known-limitations).
