# Tomato — Scalable Food Delivery Platform

**India AI Open Project | High-Concurrency Food Delivery System**

Built with Spring Boot, React, PostgreSQL, Redis GEO and RabbitMQ.

![Java 21](https://img.shields.io/badge/Java-21-orange) ![Spring Boot 3.5](https://img.shields.io/badge/Spring%20Boot-3.5-6DB33F) ![React 19](https://img.shields.io/badge/React-19-61DAFB) ![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1)



## Contents

[Overview](#project-overview) · [Features](#key-features) · [Architecture](#architecture) · [Technology](#technology-stack) · [Structure](#project-structure) · [Prerequisites](#prerequisites) · [Setup](#environment-setup) · [Docker](#docker-setup) · [Free deployment](#free-deployment) · [API](#api-documentation) · [Order lifecycle](#order-lifecycle) · [Dispatch](#dispatch-architecture) · [Testing](#testing) · [Performance](#performance-and-reliability) · [Limitations](#known-limitations) · [Security](#security) · [QA evidence](#qa-and-evaluator-documentation) · [License](#license)

## Project overview

Tomato connects customers, restaurants, riders and operations staff in one food delivery platform, designed for about 50,000 orders a day in one city. A modular Spring Boot backend handles ordering, asynchronous rider dispatch and real-time tracking, and a [React web app](frontend/README.md) serves all four roles.

Its core is rider dispatch: when a restaurant marks an order `READY`, the nearest free rider is offered the delivery and has 30 seconds to accept it. The system is built so that:

- an order never has two riders, and a rider never exceeds their capacity;
- an expired offer can never be accepted;
- HTTP retries and repeated payment webhooks have no second effect;
- dispatch events survive a crash of the application or of RabbitMQ;
- AI support has no access to anything but the caller's own order data, and cannot change it.

The dispatch guarantees were tested under load and with deliberate faults:

| Tested | Result |
|---|---|
| 100 riders and 300 orders in 2 minutes | 300 of 300 delivered, no double assignment |
| The same load with 3,790 duplicate events and a RabbitMQ stop | 300 of 300 delivered, no double assignment |
| Outages of Redis, RabbitMQ, PostgreSQL and the application | 9 of 9 recovery tests passed |
| Automated backend tests | 91 of 91 passed |

The load ran on one laptop. [Performance and reliability](#performance-and-reliability) has the timings and test conditions.

## Key features

- **Accounts:** registration and login with JWT, for customers, restaurants, riders and admins.
- **Restaurants:** profile, menu, search and popular dishes.
- **Ordering:** idempotent orders, history and ratings.
- **Payments:** signed webhook with replay protection. Payment processing currently uses sandbox/mock functionality. No real-money payment gateway or settlement integration is configured.
- **Riders:** duty status, capacity, offers and deliveries.
- **Location:** live positions and nearest-rider search with Redis GEO.
- **Dispatch:** asynchronous through RabbitMQ, with concurrency-safe assignment.
- **Live tracking:** Server-Sent Events, with an ETA recalculated on every position.
- **AI support:** answers from order data through read-only tools, with a fallback that needs no model.
- **Operations dashboard:** live dispatch map, analytics, queues and consistency checks.

## Architecture

A modular monolith: one application, with one package per business area. PostgreSQL is the source of truth. Redis and RabbitMQ can fail without causing a wrong assignment.

```mermaid
flowchart LR
  C[Customer] & R[Restaurant] & D[Rider] & A[Admin] --> API
  P[Payment provider] -- signed webhook --> API
  subgraph App[Spring Boot modular monolith]
    API[REST API, JWT] --> O[Orders and payments]
    API --> L[Rider location]
    API --> S[AI support]
    W[Dispatch worker]
    T[Tracking, SSE]
    X[Outbox publisher]
  end
  O -- state change + event, one transaction --> PG[(PostgreSQL)]
  L -- position, heartbeat --> RD[(Redis)]
  PG --> X --> MQ[[RabbitMQ]] --> W
  W -- nearby riders --> RD
  W -- offer --> PG
  RD -- pub/sub --> T --> C
  S --> LLM[OpenRouter]
```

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

### Database

The schema is in [db/migration](src/main/resources/db/migration).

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

### Location scaling

A ping is one Lua script in Redis: it updates the GEO index, the heartbeat and the latest position, and publishes to live trackers. PostgreSQL is not touched. `last_seen_at` is written in one batch every 15 seconds, so 1,000 riders cause 200 Redis calls per second and one database batch per 15 seconds, instead of 200 database writes per second.

Riders without a ping for 60 seconds are removed from the index and marked `OFFLINE`. Searches check the heartbeat too, so a stale rider is never picked between sweeps. If Redis loses its data, riders whose stored `last_seen_at` is older than 90 seconds are marked `OFFLINE` as well.

### Live tracking and ETA

`GET /api/orders/{id}/track` is a Server-Sent Events stream with the events `snapshot`, `assigned`, `location`, `status`, `eta` and `heartbeat`:

```
event: location
id: 1042-1767225600000
data: {"orderId":"…","riderId":"…","lat":23.0225,"lng":72.5714,"etaMinutes":12,"status":"PICKED_UP","locationAt":"…"}
```

```bash
curl -N localhost:8080/api/orders/<order id>/track -H 'Authorization: Bearer <jwt>'
```

Browsers' `EventSource` cannot send headers, so this one route also accepts `?access_token=`. A client that reconnects with `Last-Event-ID` receives the statuses it missed, then a new snapshot. The stream closes after delivery or cancellation. Redis pub/sub carries updates between application instances, and the heartbeat repairs anything a lost message left out.

The ETA is straight-line distance × 1.3 for roads ÷ 25 km/h, both configurable, recalculated on every ping:

| Status | ETA |
|---|---|
| `ACCEPTED` | remaining preparation time + 2 min handover + restaurant to customer |
| `READY` with a rider | rider to restaurant + 2 min handover + restaurant to customer |
| `PICKED_UP` | rider to customer |

If the order is unpaid, has no rider yet, or the rider's position is older than 60 seconds, `etaMinutes` is `null` rather than a guess.

### AI support

```bash
curl -X POST localhost:8080/api/support/ask -H 'Authorization: Bearer <jwt>' -H 'Content-Type: application/json' \
  -d '{"order_id":"<uuid>","question":"Where is my order?"}'
```

The model gets five read-only tools: `getOrderDetails`, `getOrderStatus`, `getRiderLocation`, `getOrderETA` and `getDelayInformation`. It has no tool that changes anything.

- **Ownership:** checked before the model is called and again inside every tool, using the caller's identity from the token. No prompt can reach someone else's order.
- **Grounding:** an answer given without a successful tool call is thrown away. The response also carries the `facts` read directly from the system.
- **Fallback:** without a key, or when the provider fails or takes longer than 20 seconds, the answer is built from the same facts and marked `"source": "FALLBACK"`.

Delay reasons are calculated from recorded timestamps, not by the model. Each stage is compared with its expected duration and the largest overrun is reported with evidence and a confidence. The model only puts the result into words. Admins can read it at `GET /api/admin/orders/{id}/delay`.

## Technology stack

| Area | Technology |
|---|---|
| Backend | Java 21, Spring Boot 3.5.16, Spring Security, Spring AI 1.1.8, springdoc-openapi 2.8.17 |
| Data | PostgreSQL 16, Flyway, JPA/Hibernate, JDBC |
| Messaging and live data | RabbitMQ 3, Redis 7 |
| Frontend | React 19.3, TypeScript 7.1, Vite 8.4, Tailwind CSS 4.3, TanStack Query 5, Leaflet 1.9 |
| Tests | JUnit, Testcontainers 1.21, Vitest 5.1, Playwright 1.66 |
| Delivery | Docker Compose, nginx, GitHub Actions |

## Project structure

```
src/main/java/com/tomato/   backend, one package per business area
src/main/resources/         application.yml and Flyway migrations (db/migration)
src/test/                   backend tests
frontend/src/               web app: pages, components, services, hooks, stores
frontend/e2e/               browser test of a whole delivery
simulator/simulate.mjs      load simulator with riders, restaurants and customers
evaluator/                  test evidence and demo programs
.github/workflows/ci.yml    backend and frontend checks
docker-compose.yml          the whole stack
```

Backend packages: `auth`, `customer`, `restaurant`, `rider`, `order`, `payment`, `dispatch`, `location`, `tracking`, `notification`, `supportai`, `admin`, `eval`, plus shared `common` and `infrastructure`.

## Prerequisites

| To | You need |
|---|---|
| Run everything | Docker with Compose v2 |
| Run or test the backend outside Docker | Java 21 and Docker; Maven comes with the wrapper |
| Develop the frontend | Node 22.12 or newer |
| Run the simulator | Node 18 or newer |
| Run the browser test | Node 22.12 or newer, and Chrome |

The shell examples use Bash. On Windows, use Git Bash for them.

## Environment setup

### 1. Clone and configure

```bash
git clone https://github.com/dharmikk7610/India_AI_Open_Project.git tomato
cd tomato
cp .env.example .env
```

Open `.env` and replace every `change-me`. `JWT_SECRET` needs at least 32 bytes, for example from `openssl rand -hex 32`; with a shorter value the app refuses to start. Choose the database and RabbitMQ passwords before the first start, because both services store them in their volumes.

`PAYMENT_WEBHOOK_SECRET` already holds the public test value from the assignment. Everything else works without extra accounts; an `AI_API_KEY` is optional.

### 2a. Run everything in Docker

```bash
docker compose up -d --build --wait
```

### 2b. Or run the backend and frontend yourself

Start only the infrastructure, then the backend with the same settings:

```bash
docker compose up -d --wait postgres redis rabbitmq
set -a; . ./.env; set +a
./mvnw spring-boot:run
```

In a second terminal, start the frontend:

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

### 3. Open it

| | Docker | Run yourself |
|---|---|---|
| Web app | http://localhost:3000 | http://localhost:5180 |
| API documentation (Swagger UI) | http://localhost:8080/docs | same |
| Readiness | http://localhost:8080/actuator/health/readiness | same |

To play a whole delivery with demo accounts, follow the [web app guide](frontend/README.md#try-a-whole-delivery). It needs `WEB_DEMO_MODE=true` (Docker) or `VITE_DEMO_MODE=true` (development server), and `PAYMENT_SANDBOX=true`.

### Configuration

| Variable | Purpose | Default |
|---|---|---|
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | PostgreSQL (JDBC URL). `DATABASE_URL`, `DATABASE_USERNAME` and `DATABASE_PASSWORD` also work; Docker Compose uses these | local compose database |
| `REDIS_HOST`, `REDIS_PORT` | Redis | `localhost`, `6381` |
| `RABBITMQ_HOST`, `RABBITMQ_PORT`, `RABBITMQ_USERNAME`, `RABBITMQ_PASSWORD` | RabbitMQ | `localhost`, `5673` |
| `JWT_SECRET` | Signs access tokens; at least 32 bytes, or the app refuses to start | required |
| `PAYMENT_WEBHOOK_SECRET` | Verifies payment webhooks | required |
| `PAYMENT_WEBHOOK_TOLERANCE` | Accepted age of a webhook signature | `5m` |
| `ORDER_AUTO_ACCEPT_ON_PAYMENT` | Payment moves the order to `ACCEPTED` by itself | `true` |
| `EVAL_ENABLED` | Enables `/api/eval/actors`, which the simulator needs. Always off in the production profile | `false` |
| `RATE_LIMIT_LOGIN` | Logins allowed per account and minute, wherever they come from | `20` |
| `PAYMENT_SANDBOX` | Lets customers simulate the provider's answer. Keep it off in production | `false` |
| `CORS_ALLOWED_ORIGINS` | Web origins that may call the API directly, separated by commas. Not needed behind the web container | none |
| `WEB_DEMO_MODE` | Builds the web app with demo logins and simulated GPS | `false` |
| `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL` | Language model, through OpenRouter or any OpenAI-compatible API | no key: fallback answers |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Admin account created on first start | none |

Dispatch, ETA and rate-limit settings are in [application.yml](src/main/resources/application.yml).

## Docker setup

| Command | Effect |
|---|---|
| `docker compose up -d --build --wait` | Builds the images, starts all five services and waits until they are healthy. If they already run, containers whose image or settings changed are **replaced**; data in the volumes stays |
| `docker compose ps` | Shows state and health |
| `docker compose logs -f app` | Follows the backend log |
| `docker compose down` | Stops and removes the containers. Data stays |
| `docker compose down -v` | Also **deletes the database and queues** |

If a port is taken, set `WEB_PORT` or `APP_PORT` in `.env`. The project is always named `tomato`, so a second copy of the repository on the same computer would take over the containers and data of the first. Give it another name with `-p` and other ports.

There is one Compose file. The environments differ in their settings:

| Setting | Development | Staging, evaluation | Production |
|---|---|---|---|
| `EVAL_ENABLED` | `true` for the simulator | `true` | `false` |
| `PAYMENT_SANDBOX` | `true` | `true` | `false` |
| `WEB_DEMO_MODE` | optional | optional | `false` |
| Secrets | your own values in `.env` | own values | a secret store |
| HTTPS | not needed on localhost | recommended | required, in front of the web container |
| API port | open | internal network only | not published |

The production column lists the settings for live operation. The next section covers a public demo with test payments.

## Free deployment

The project is configured for a public demo on free plans, and the production image has run locally against the real Neon, Upstash and CloudAMQP services. Hosting it on Railway and Vercel is the next step.

| Part | Service | Connection |
|---|---|---|
| Web app | Vercel | calls the backend over HTTPS |
| Backend with the RabbitMQ consumers | Railway | [Dockerfile](Dockerfile), [railway.json](railway.json) |
| PostgreSQL | Neon | TLS, direct address |
| Redis GEO | Upstash, or a Redis service on Railway | TLS |
| RabbitMQ | CloudAMQP | TLS |

- [Free deployment guide](FREE_DEPLOYMENT_GUIDE.md): free limits, steps for each service, and an online checklist
- [Environment variables](DEPLOYMENT_ENV_TEMPLATE.md) for Railway and Vercel
- [Cloud integration report](PHASE_2_INTEGRATION_REPORT.md): Tomato running locally against the real Neon, Upstash and CloudAMQP services
- [Production readiness report](PRODUCTION_READINESS_REPORT.md): test results, hosting costs, and requirements for live operation

`SPRING_PROFILES_ACTIVE=prod` turns on the [production settings](src/main/resources/application-prod.yml). The backend then keeps the evaluation endpoint off, and refuses to start with weak or public secrets or an open CORS setting.

The free allowances cover demos, not permanent hosting: Neon's free hours last about 16 days of continuous running a month.

## API documentation

`/docs` has every schema and status code. The main routes:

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
| `GET /api/orders/{id}/track` | customer | Live tracking stream |
| `POST /api/payments/webhook` | payment provider | Payment result |
| `POST /api/payments/orders/{id}/sandbox` | customer | Simulated payment result, only with `PAYMENT_SANDBOX=true` |
| `POST /api/riders/{id}/location` | rider | GPS ping, every 5 seconds |
| `GET` or `POST /api/riders/{id}/offers` | rider | Open offers |
| `POST /api/riders/{id}/offers/{offerId}/accept`, `/reject` | rider | Answer an offer |
| `POST /api/support/ask` | customer | AI support |
| `POST /api/eval/actors` | evaluator | Test accounts, only with `EVAL_ENABLED=true` |
| `GET /api/admin/...` | admin | Overview, analytics, riders, metrics, invariants, queues, delay reasons |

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

A repeated key returns the original order with `200`. The same key with a different payload gets `409`.

### Payment webhook

The provider signs `<unix seconds>.<raw body>` with HMAC-SHA256:

```bash
BODY='{"id":"payment-event-001","type":"payment.succeeded","data":{"order_id":"<uuid>","amount":450.00}}'
T=$(date +%s)
SIG=$(printf '%s.%s' "$T" "$BODY" | openssl dgst -sha256 -hmac 'whsec_aiopen_r2_test' | sed 's/^.* //')
curl -X POST localhost:8080/api/payments/webhook -H 'Content-Type: application/json' \
  -H "X-Signature: t=$T,v1=$SIG" -d "$BODY"
```

The signature is checked against the raw bytes, in constant time, before the body is parsed. The event record, payment and order change then commit in one transaction.

| Case | Response |
|---|---|
| Processed, ignored type, or repeated event | `200` with `status` `processed`, `ignored` or `duplicate` |
| Missing, malformed, forged or stale signature | `401 INVALID_SIGNATURE` |
| Amount differs from the order total | `422 AMOUNT_MISMATCH`, recorded as rejected |
| Unknown order | `404`; not recorded, so the provider can retry |

### Errors

Every failure has the same body:

```json
{"timestamp":"2026-01-01T10:00:00Z","status":409,"error":"OFFER_EXPIRED","message":"This offer has expired","path":"/api/riders/…/accept","details":[]}
```

## Order lifecycle

`PLACED → ACCEPTED → READY → PICKED_UP → DELIVERED`

```mermaid
stateDiagram-v2
  [*] --> PLACED
  PLACED --> ACCEPTED: payment succeeded
  ACCEPTED --> READY: restaurant
  READY --> PICKED_UP: assigned rider
  PICKED_UP --> DELIVERED: assigned rider
  PLACED --> CANCELLED
  ACCEPTED --> CANCELLED
  READY --> CANCELLED
```

| Change | Who | Condition |
|---|---|---|
| `PLACED` → `ACCEPTED` | the system after payment, or the restaurant | Payment succeeded |
| `ACCEPTED` → `READY` | restaurant | Starts the search for a rider |
| `READY` → `PICKED_UP` | assigned rider | A rider has accepted |
| `PICKED_UP` → `DELIVERED` | assigned rider | Frees the rider's capacity |

- **Acceptance:** by default a successful payment accepts the order. With `ORDER_AUTO_ACCEPT_ON_PAYMENT=false` the restaurant does it, which is still impossible before payment.
- **Cancellation:** customers can cancel until acceptance, restaurants until `READY`, admins until pickup. Open offers are cancelled, the rider's capacity is freed, and a paid order becomes `REFUND_PENDING`.
- **Retries:** setting the status an order already has returns `200` and changes nothing. Any other change gets `409 ILLEGAL_TRANSITION`.

## Dispatch architecture

```mermaid
sequenceDiagram
  participant R as Restaurant
  participant API
  participant PG as PostgreSQL
  participant MQ as RabbitMQ
  participant W as Worker
  participant RD as Redis
  participant D as Rider
  R->>API: status READY
  API->>PG: order + outbox event, one transaction
  API-->>R: 200
  PG->>MQ: outbox publisher, broker confirms
  MQ->>W: order-ready
  W->>RD: GEOSEARCH, fresh heartbeats only
  W->>PG: lock order and rider, insert offer (30 s)
  D->>API: accept
  API->>PG: lock order, rider, offer; check; assign
```

- **Selection:** riders must be online, have a heartbeat younger than 60 seconds, have spare capacity, and not have been offered this order before. The nearest wins; at equal distance, the one with more spare capacity. Open offers count towards capacity, so riders are not offered more than they can carry.
- **Timeout:** each offer writes an outbox event that becomes due when the offer expires. The wait is stored in PostgreSQL, so a restart cannot lose it. A rejection triggers the next search at once.
- **Nobody free:** the search repeats with exponential backoff (1 to 15 seconds) and a radius that grows from 3 to 12 km. After 25 failed searches the order is marked `FAILED`, the restaurant is notified, and an admin can restart dispatch.
- **Lost events:** the outbox publisher marks an event as sent only after RabbitMQ confirms it. Messages that keep failing go to a dead-letter queue, and a reconciler requeues any waiting order that nothing is scheduled to move on.

### Atomic assignment

Accepting an offer is one transaction ([OfferService.accept](src/main/java/com/tomato/dispatch/OfferService.java)):

1. Lock the order, then the rider, then the offer with row locks (`SELECT … FOR UPDATE` semantics).
2. Check that the offer is pending and unexpired, the order still needs a rider, and the rider is online with room to spare.
3. Add one to the rider's load, but only where `active_load < capacity`.
4. Mark the offer accepted, but only where it is still pending and unexpired.
5. Insert the assignment and mark the order assigned.

Competing requests wait for the lock and then see the new state. Every transaction takes locks in the same order and touches one order and at most one rider, so dispatch and acceptance cannot deadlock each other. If the checks were ever wrong, the unique indexes and the capacity check would still refuse the write.

### Duplicate events

Messages may arrive twice or out of order. That is harmless, because a worker does not act on the message itself: it looks at whether the order currently needs an offer. A short Redis lease also keeps two workers from searching for the same order at once. It is only an optimisation; without Redis the locks give the same result.

### Late acceptance

The deadline is compared with the clock after the locks are acquired, inside the transaction. A rider who accepts too late gets `409 OFFER_EXPIRED`, even if the timeout job has not run yet or the order has already gone to someone else.

| `409` code | Meaning |
|---|---|
| `OFFER_EXPIRED` | More than 30 seconds passed |
| `OFFER_ALREADY_ACCEPTED`, `OFFER_REJECTED`, `OFFER_CANCELLED` | The offer was already settled |
| `ORDER_ALREADY_ASSIGNED`, `ORDER_NOT_AWAITING_RIDER` | The order no longer needs a rider |
| `RIDER_AT_CAPACITY`, `RIDER_OFFLINE` | The rider cannot take it now |

An offer that belongs to another rider gets `403`.

## Testing

Latest results. The first two suites were repeated after the deployment changes; the rest is from the [QA report](QA_REPORT.md) of 27 December 2026. Tests with the production profile are in the [readiness report](PRODUCTION_READINESS_REPORT.md).

| Suite | Command | Result |
|---|---|---|
| Backend | `./mvnw test` | 91 of 91; 8 optional cloud tests are skipped |
| Cloud services | see the [integration report](PHASE_2_INTEGRATION_REPORT.md) | 8 of 8 |
| Frontend unit tests | `cd frontend && npm test` | 13 of 13 |
| Browser test, whole delivery | `cd frontend && npm run e2e` | 25 of 25 steps |
| Payment webhook security | `./mvnw test -Dtest=PaymentTest`, and the program below | 25 of 25 in the QA round |
| Dispatch simulator | see [below](#dispatch-simulator) | passed |

### Backend

The tests need Java 21 and Docker. They run the whole application over HTTP against real PostgreSQL, Redis and RabbitMQ started by Testcontainers; the language model is replaced by a local server that speaks the same protocol. Two JVMs share the work, each with its own containers. Use `-Dtest.forks=1` on a small machine.

On Windows, one of the two can fail to find Docker ("Could not find a valid Docker environment"), and all its tests fail with it. Set `DOCKER_HOST=npipe:////./pipe/docker_engine` before running the tests.

The concurrency tests are in [DispatchTest](src/test/java/com/tomato/dispatch/DispatchTest.java): simultaneous workers, duplicate messages, parallel acceptance, a race exactly at the deadline, and a busy period with 40 orders and 12 riders.

### Browser

The browser test needs a running backend with `PAYMENT_SANDBOX=true`, the development server with `VITE_DEMO_MODE=true`, Chrome, and `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the environment.

### Payment webhook

To send forged, changed, old, wrong-amount, valid and repeated events for one unpaid order to the running app:

```bash
node evaluator/demo/payment.mjs <order id> <order total>
```

### Dispatch simulator

It needs a running backend with `EVAL_ENABLED=true`, and adds test records to its database:

```bash
set -a; . ./.env; set +a      # admin login for server-side percentiles
node simulator/simulate.mjs --url http://localhost:8080 --riders 100 --orders 300 --duration 120
```

Riders move and send a position every 5 seconds. About 8% of offers are rejected, 5% ignored until they expire and then accepted too late, and 10% answered slowly; some riders tap accept twice and some customers submit twice. The script counts double assignments and capacity violations from what riders experience, compares that with the database, and exits with code 1 on any violation or unassigned order. Reports are saved in `simulator/results`.

## Performance and reliability

100 riders with capacity 2 and 300 orders in 2 minutes. The fault run added 3,790 duplicate queue events and stopped RabbitMQ for 5 seconds in the middle.

| | Normal run | With faults |
|---|---|---|
| Orders assigned and delivered | 300 of 300 | 300 of 300 |
| Assigned within the 2 minutes | 295 | 292 |
| Double assignments | 0 | 0 |
| Capacity violations | 0 | 0 |
| Expired offers accepted | 0 of 19 attempts | 0 of 15 attempts |
| `READY` to first offer, P50 / P95 / P99 | 109 / 581 / 1,393 ms | 0.2 / 39.6 / 42.7 s |
| `READY` to assigned, P50 / P95 / P99 | 1.9 / 31.2 / 34.1 s | 3.8 / 44.7 / 70.3 s |
| HTTP requests / failed | 33,248 / 0 | 34,070 / 0 |

Time to assignment mostly measures the simulated riders: an ignored offer holds an order for the full 30 seconds.

**These are results from a test environment, not guaranteed production capacity.** The whole stack and the simulator shared one laptop (8 CPU threads, 7.4 GB of memory for Docker), with one instance of each service. Timings vary between runs. Thousands of riders, several application instances and long runs have not been tested.

In separate tests, Redis, RabbitMQ, PostgreSQL and the application were each stopped and started again, and waiting orders continued by themselves. During a Redis outage, ordering works but tracking and dispatch pause.

## Known limitations

- **Payment provider:** none is connected. Payments come from signed test events or the sandbox.
- **HTTPS and hosting:** the project runs locally and is not hosted yet. The Docker setup has no TLS of its own, and browsers share GPS only over HTTPS or on localhost.
- **AI provider:** live answers need an `AI_API_KEY`. Live tests used the free model `nvidia/nemotron-3.5-super-vl:free`, which has daily limits; the default model, `openai/gpt-4o-mini`, was not tested live.
- **Prices without a menu:** a restaurant that has not published a menu accepts item prices from the request, as in the assignment's example. Delivery fees, taxes and rider earnings are not modelled.
- **Client addresses:** the API trusts `X-Forwarded-For` from private networks, for the web container. In production, publish only the web port; otherwise the login rate limit can be bypassed on the API port. The production profile reads `X-Real-IP` instead, which the host sets.
- **Refunds:** `REFUND_PENDING` only marks the payment; no provider is called.
- **Vanished riders:** if a rider goes offline after accepting, the order is not reassigned automatically. An admin can cancel it.
- **ETA:** uses straight-line distance and an average speed, not live traffic. A rider's other delivery is not included. `TRAFFIC_DELAY` is therefore inferred from slow progress and has low confidence.
- **Small rider pools:** each rider is offered an order once. If everyone nearby declines, the order waits for new riders.
- **Tokens:** access tokens cannot be revoked before they expire, and there are no refresh tokens.
- **Redis Cluster:** the location script uses several keys, so it needs a single Redis primary, with replicas if wanted.
- **Not built:** route batching beyond simple capacity, and surge-aware assignment.

## Security

- **Authentication:** passwords are hashed with BCrypt. Login returns a signed JWT that is valid for two hours.
- **Authorization:** the role is checked on every route and ownership on every record. Nobody can register as an admin.
- **Webhooks:** HMAC-SHA256 over the raw body, compared in constant time, with a five-minute time limit and one-time event IDs.
- **Idempotency:** a unique key per customer prevents duplicate orders; a unique event ID prevents duplicate payments.
- **Rate limits:** on registration, login and AI support.
- **Secrets:** read from environment variables only. `.env` is ignored by Git, and `.env.example` contains no real secrets.
- **Production profile:** stops at startup when a secret is weak or public, or CORS is open.

For live operation, switch off `EVAL_ENABLED` and `PAYMENT_SANDBOX`, replace the webhook secret, add HTTPS and stop publishing the API port. The [QA report](QA_REPORT.md#8-production-configuration-review) has the full list.

## QA and evaluator documentation

- [Evidence index](evaluator/README.md): each requirement with its result and the raw output
- [QA report](QA_REPORT.md): test conditions, results, fixed bugs and open points
- [Dispatch run](evaluator/evidence/1-dispatch/dispatch-exact.txt) and [fault run](evaluator/evidence/1-dispatch/dispatch-faults.txt): full simulator output and database checks
- [Web app guide](frontend/README.md)

## License

No license has been chosen, so no permission to reuse, change or distribute this code is granted.
