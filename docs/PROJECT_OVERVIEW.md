# Project overview

Tomato is a food delivery platform for customers, restaurants, riders and operations staff. It was built for the India AI Open Project and is designed for about 50,000 orders a day in one city. That is a design target: the [measured load](PHASE_1_IMPLEMENTATION.md#dispatch-under-load) is 300 orders in 2 minutes on one laptop.

## Purpose

The hard part of food delivery is dispatch: many orders become ready at once, riders move, and every message can arrive twice or not at all. Tomato is built so that an order never has two riders, a rider never carries more than they can, and nothing is lost when a part of the system fails.

## Architecture

A modular monolith: one Spring Boot application with one package per business area. PostgreSQL is the source of truth. Redis and RabbitMQ can fail without causing a wrong assignment. The README has the [component diagram](../README.md#architecture).

| Part | Role |
|---|---|
| Frontend | React app served by nginx, which forwards `/api` to the backend on the same origin |
| Backend | REST API, order rules, payments and background workers in one Spring Boot application |
| PostgreSQL | All lasting data, row locks and constraints |
| Redis | Live positions, heartbeats, dispatch leases, rate limits, and fan-out of tracking updates |
| RabbitMQ | Dispatch and notification queues, with dead-letter queues |
| Authentication | Stateless JWT; the role is checked per route and ownership per record |
| Dispatch worker | Consumes order events, finds riders and creates offers |
| Realtime tracking | One SSE stream per open tracking page |
| AI integration | Spring AI with OpenRouter or any OpenAI-compatible API; optional |

Why it is built this way:

| Decision | Reason |
|---|---|
| Modular monolith instead of microservices | An order, its payment and its assignment change in one database transaction. One service is also cheaper to run |
| Outbox table between PostgreSQL and RabbitMQ | A state change and its event are saved together, so a crash cannot lose the event |
| Row locks and unique indexes instead of a Redis lock | The guarantee holds even when Redis is down or a lock expires too early |
| Live positions only in Redis | 1,000 riders would otherwise cause 200 database writes per second |
| Server-Sent Events instead of WebSockets | Tracking only sends data to the customer, and SSE can resume with `Last-Event-ID` |
| AI limited to read-only tools | No prompt can change an order or reach someone else's data |

## Deployment architecture

```mermaid
flowchart LR
  B[Browser] -- HTTPS --> V[Vercel: React app]
  B -- HTTPS, JWT --> R[Railway: Spring Boot, one instance]
  R -- TLS --> N[(Neon PostgreSQL)]
  R -- TLS --> U[(Upstash Redis)]
  R -- TLS --> Q[[CloudAMQP RabbitMQ]]
```

| | Address |
|---|---|
| Web app | https://tomato-ivory.vercel.app |
| Backend | https://happy-joy-production-65e19941.up.railway.app (API only: the address itself has no page and answers 401) |
| API documentation | https://happy-joy-production-65e19941.up.railway.app/docs |

The hosted setup is a demo with test payments and a single backend instance, so it is not highly available. See [phase 3](PHASE_3_DEPLOYMENT.md). Locally, Docker Compose runs the same application with nginx in front of it.

## Technology stack

| Area | Technology |
|---|---|
| Backend | Java 21, Spring Boot 3.5.16, Spring Security, Spring AI 1.1.8, springdoc-openapi 2.8.17 |
| Data | PostgreSQL, Flyway, JPA/Hibernate, JDBC |
| Messaging and live data | RabbitMQ, Redis |
| Frontend | React 19.3, TypeScript 7.1, Vite 8.4, Tailwind CSS 4.3, TanStack Query 5, Leaflet 1.9 |
| Tests | JUnit, Testcontainers 1.21, Vitest 5.1, Playwright 1.66 |
| Delivery | Docker Compose, nginx, GitHub Actions |

The services differ between the environments:

| | Docker Compose and automated tests | Hosted demo |
|---|---|---|
| PostgreSQL | 16 (`postgres:16-alpine`) | 18.7 on Neon |
| Redis | 7 (`redis:7-alpine`) | Upstash |
| RabbitMQ | 3 (`rabbitmq:3-management`) | CloudAMQP |

## Backend modules

All packages are in [src/main/java/com/tomato](../src/main/java/com/tomato).

| Package | Responsibility |
|---|---|
| `auth` | Registration, login, tokens, own profile |
| `customer`, `restaurant` | Customer records; restaurant profiles, menus, search and popular dishes |
| `order` | Orders, status changes, history, ratings, lists |
| `payment` | Signed webhook, sandbox payments |
| `dispatch` | Worker, offers, assignment, timeouts |
| `rider`, `location` | Riders and capacity; positions, heartbeats and GEO search |
| `tracking` | Live stream and ETA |
| `notification` | Messages to users |
| `supportai` | Support answers and delay reasons |
| `admin` | Overview, analytics, metrics, consistency checks |
| `eval` | Test accounts for the evaluator and the simulator; off unless `EVAL_ENABLED=true` |
| `common`, `infrastructure` | Errors, security, outbox, RabbitMQ, rate limits, startup checks |

## Database

The schema is in [db/migration](../src/main/resources/db/migration).

```mermaid
erDiagram
  users ||--o| customers : is
  users ||--o| restaurants : is
  users ||--o| riders : is
  customers ||--o{ orders : places
  restaurants ||--o{ orders : receives
  restaurants ||--o{ menu_items : sells
  orders ||--|{ order_items : contains
  orders ||--o| order_ratings : "rated by"
  orders ||--|| payments : "paid by"
  orders ||--o{ order_status_history : records
  orders ||--o{ rider_offers : generates
  orders ||--o{ dispatch_attempts : logs
  orders ||--o{ outbox_events : publishes
  riders ||--o{ rider_offers : receives
  rider_offers ||--o| rider_assignments : becomes
```

`webhook_events` and `notifications` complete the set. These constraints hold even if the application has a bug:

| Rule | Enforced by |
|---|---|
| One rider per order | partial unique index `ux_assignment_one_per_order` |
| One open offer per order | partial unique index `ux_offer_one_pending_per_order` |
| A rider is offered an order at most once | unique `(order_id, rider_id)` |
| Load within capacity | check `ck_rider_load` |
| One order per idempotency key and customer | unique `(customer_id, idempotency_key)` |
| A webhook event is processed once | unique `provider_event_id` |

## Frontend

One [React application](../frontend/README.md) for all four roles. Each page is loaded on demand.

| Role | Pages |
|---|---|
| Customer | Dashboard, restaurants, cart, checkout, orders, live tracking, profile |
| Restaurant | Dashboard, orders, menu, profile |
| Rider | Dashboard, offers, deliveries, profile |
| Admin | Dashboard, orders, riders, restaurants, live dispatch, analytics, support assistant |

It shows only what the backend reports. A failed request appears as an error, never as sample data.

## Important API endpoints

| Route | Who | Purpose |
|---|---|---|
| `POST /api/auth/register`, `/login` | anyone | Get an account and a token |
| `GET`, `PUT /api/auth/me` | everyone logged in | Own profile |
| `GET /api/restaurants`, `/{id}`, `/{id}/menu`, `/popular-dishes` | everyone logged in | Search restaurants and dishes |
| `PUT /api/restaurants/{id}`, `POST`, `PUT`, `DELETE …/menu` | restaurant | Profile and menu |
| `GET /api/orders` | everyone logged in | Own orders, filtered and in pages; all orders for admins |
| `POST /api/orders` | customer | Place an order; send an `Idempotency-Key` |
| `POST /api/orders/{id}/rating` | customer | One to five stars after delivery |
| `GET /api/orders/{id}` | those involved | Order details and history |
| `POST /api/orders/{id}/status` | depends on status | Move the order on |
| `GET /api/orders/{id}/track` | the order's customer, admin | Live tracking stream |
| `POST /api/payments/webhook` | payment provider | Payment result |
| `POST /api/payments/orders/{id}/sandbox` | customer | Simulated payment result, only with `PAYMENT_SANDBOX=true` |
| `POST /api/riders/{id}/location` | rider | GPS ping, every 5 seconds |
| `GET` or `POST /api/riders/{id}/offers` | rider | Open offers |
| `POST /api/riders/{id}/offers/{offerId}/accept`, `/reject` | rider | Answer an offer |
| `POST /api/support/ask` | customer | AI support |
| `POST /api/eval/actors` | evaluator | Test accounts, only with `EVAL_ENABLED=true` |
| `GET /api/admin/...` | admin | Overview, analytics, riders, metrics, invariants, queues, delay reasons |

The [Swagger UI](https://happy-joy-production-65e19941.up.railway.app/docs) lists every schema and status code. The examples below use a local backend.

## Assignment contracts

Field names are exactly those of the assignment. Answers may contain additional fields where noted.

### Evaluation actors

`POST /api/eval/actors` needs no token. It exists only with `EVAL_ENABLED=true`; otherwise it answers 404 and is missing from the API documentation.

```json
{"riders":100,"restaurants":10,"customers":100,"near":{"lat":23.0225,"lng":72.5714},"rider_capacity":2}
```

The answer, with status 200:

```json
{"riders":[{"id":"<uuid>","token":"<jwt>","capacity":2}],
 "restaurants":[{"id":"<uuid>","token":"<jwt>"}],
 "customers":[{"id":"<uuid>","token":"<jwt>"}]}
```

The accounts are real database records, and the tokens are valid for 12 hours. Riders start online, up to 2 km from `near`. They need a position at least every 60 seconds to stay online. Each number can be 0 to 2,000. `rider_capacity` can be 1 to 10; without it, it is 2.

### Authentication

```bash
curl -X POST localhost:8080/api/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"asha@example.com","password":"correct-horse","role":"CUSTOMER","name":"Asha"}'
# {"id":"<customer id>","role":"CUSTOMER","token":"<jwt>","expires_in_seconds":7200}

curl localhost:8080/api/orders/<order id> -H 'Authorization: Bearer <jwt>'
```

Restaurants also send `lat` and `lng`; riders may send `capacity`. Nobody can register as an admin. Identity and role always come from the signed token, never from a request body.

### Orders

```bash
curl -X POST localhost:8080/api/orders -H 'Authorization: Bearer <jwt>' \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: 7f1c' \
  -d '{"restaurant_id":"<uuid>","delivery_lat":23.03,"delivery_lng":72.58,
       "delivery_address":"12 Riverside Apartments","items":[{"menu_item_id":"<uuid>","quantity":2}]}'
```

The server takes names and prices from the menu. Only a restaurant that has no menu accepts free-form items: `{"name":"Thali","quantity":2,"unit_price":225}`.

A new order gets `201`. `id`, `status` and `total` are the fields of the assignment; the customer, restaurant, items, payment and dispatch status, position and history follow:

```json
{"id":"<uuid>","status":"PLACED","total":450.00}
```

| `Idempotency-Key` | Answer |
|---|---|
| New | `201`, header `Idempotent-Replayed: false` |
| Repeated by the same customer with the same content, also at the same moment | `200` with the original order, header `Idempotent-Replayed: true` |
| Repeated with other content | `409 IDEMPOTENCY_KEY_REUSED` |
| Missing | Allowed, but every request then creates an order |

### Rider offers

`GET /api/riders/{id}/offers` with the rider's token. `POST` gives the same answer.

```json
{"offers":[{"offer_id":"<uuid>","order_id":"<uuid>"}]}
```

Only offers that can still be accepted are listed; an offer disappears after 30 seconds. Without one, the answer is `{"offers":[]}`. Another rider's list gets `403`. To accept, send `POST /api/riders/{id}/offers/{offerId}/accept` without a body:

```json
{"offer_id":"<uuid>","order_id":"<uuid>","assignment_id":"<uuid>","status":"ACCEPTED"}
```

[Phase 1](PHASE_1_IMPLEMENTATION.md#late-acceptance) lists the `409` codes.

### Live tracking

`GET /api/orders/{id}/track` with the token of the order's customer answers with `text/event-stream`:

```
event: location
data: {"orderId":"<uuid>","riderId":"<uuid>","lat":23.0225,"lng":72.5714,"etaMinutes":12,"status":"PICKED_UP","locationAt":"<time>"}
```

`locationAt` is additional. `riderId`, `lat`, `lng` and `etaMinutes` are `null` while they are unknown. Another customer gets `403`. [Phase 1](PHASE_1_IMPLEMENTATION.md#live-tracking-with-sse) explains the events and reconnecting.

### Payment webhook

The provider signs `<unix seconds>.<raw body>` with HMAC-SHA256:

```bash
BODY='{"id":"payment-event-001","type":"payment.succeeded","data":{"order_id":"<uuid>","amount":450.00}}'
T=$(date +%s)
SIG=$(printf '%s.%s' "$T" "$BODY" | openssl dgst -sha256 -hmac 'whsec_aiopen_r2_test' | sed 's/^.* //')
curl -X POST localhost:8080/api/payments/webhook -H 'Content-Type: application/json' \
  -H "X-Signature: t=$T,v1=$SIG" -d "$BODY"
```

The example uses the secret of the assignment, which works with the local setup. The production profile accepts it only in [evaluation mode](DEPLOYMENT_GUIDE.md#evaluation-mode).

The signature is checked against the raw bytes, in constant time, before the body is parsed. The event record, payment and order change then commit in one transaction.

| Case | Response |
|---|---|
| Processed, ignored type, or repeated event | `200` with `{"status":"processed"}`, `ignored` or `duplicate` |
| Missing, malformed or forged signature, or a time more than 5 minutes away | `401 INVALID_SIGNATURE` |
| Amount differs from the order total | `422 AMOUNT_MISMATCH`, recorded as rejected; a repetition gets `422` again |
| Unknown order | `404`; not recorded, so the provider can retry |

### Errors

Every failure has the same body:

```json
{"timestamp":"2026-01-01T10:00:00Z","status":409,"error":"OFFER_EXPIRED","message":"This offer has expired","path":"/api/riders/…/accept","details":[]}
```
