# Tomato — Scalable Food Delivery Platform

**India AI Open Project | High-Concurrency Food Delivery System**

Built with Spring Boot, React, PostgreSQL, Redis GEO and RabbitMQ.

![Java 21](https://img.shields.io/badge/Java-21-orange) ![Spring Boot 3.5](https://img.shields.io/badge/Spring%20Boot-3.5-6DB33F) ![React 19](https://img.shields.io/badge/React-19-61DAFB) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1)

## Live demo

| | Address |
|---|---|
| Web app | https://tomato-ivory.vercel.app |
| Backend health | https://happy-joy-production-65e19941.up.railway.app/actuator/health |
| API documentation | https://happy-joy-production-65e19941.up.railway.app/docs |

The demo runs on free plans with one backend instance and test payments, so it may be offline at times. The web app reaches the backend; a complete delivery has been tested locally, but not on the hosted setup yet.

## Contents

[Screenshots](#screenshots) · [Problem](#problem-statement) · [Overview](#project-overview) · [Features](#key-features) · [Architecture](#architecture) · [Technology](#technology-stack) · [Structure](#project-structure) · [Setup](#environment-setup) · [Docker](#docker-setup) · [Demo mode](#demo-mode) · [Deployment](#deployment-and-cicd) · [API](#api-documentation) · [Dispatch](#dispatch-architecture) · [Testing](#testing) · [Performance](#performance-and-reliability) · [Limitations](#known-limitations) · [Security](#security) · [Documentation](#documentation) · [License](#license)

## Screenshots

Taken from a local test run on 27 December 2026, in demo mode: accounts, payments and rider movement are simulated.

**The customer follows the rider live, with the estimated arrival time**

![Live tracking page with map, rider, progress and an estimated arrival of 8 minutes](docs/images/live-tracking.png)

| 1. The customer finds a restaurant | 2. The customer fills the cart |
|---|---|
| ![Customer home page with nearby restaurants](docs/images/customer-home.png) | ![Restaurant menu with the cart beside it](docs/images/restaurant-menu.png) |
| **3. The restaurant prepares the order** | **4. The rider has 30 seconds to accept** |
| ![Restaurant dashboard with a paid order and the button Mark ready](docs/images/restaurant-dashboard.png) | ![Delivery offer with map, countdown and the buttons Reject and Accept](docs/images/rider-offer.png) |
| **5. Operations watch the live dispatch** | **6. Analytics from recorded orders** |
| ![Admin map with orders and riders](docs/images/admin-dispatch.png) | ![Admin charts of orders, revenue and dispatch times](docs/images/admin-analytics.png) |

## Problem statement

In food delivery, many orders become ready at the same time while riders keep moving. The system must quickly find a nearby rider for each order, even when messages arrive twice, riders do not answer, or a server fails. Typical failures are two riders sent to one order, riders with too many orders, lost orders and payments counted twice. Tomato is built to rule these out.

## Project overview

Tomato connects customers, restaurants, riders and operations staff in one food delivery platform, designed for about 50,000 orders a day in one city. A modular Spring Boot backend handles ordering, asynchronous rider dispatch and real-time tracking, and a [React web app](frontend/README.md) serves all four roles.

Its core is rider dispatch: when a restaurant marks an order `READY`, the nearest free rider is offered the delivery and has 30 seconds to accept it. The system is built so that:

- an order never has two riders, and a rider never exceeds their capacity;
- an expired offer can never be accepted;
- HTTP retries and repeated payment webhooks have no second effect;
- dispatch events survive a crash of the application or of RabbitMQ;
- AI support has no access to anything but the caller's own order data, and cannot change it.

The dispatch guarantees were tested under load and with deliberate faults, **on a local computer, not on the hosted demo**:

| Tested | Result |
|---|---|
| 100 riders and 300 orders in 2 minutes | 300 of 300 delivered, no double assignment |
| The same load with 3,790 duplicate events and a RabbitMQ stop | 300 of 300 delivered, no double assignment |
| Outages of Redis, RabbitMQ, PostgreSQL and the application | 9 of 9 recovery tests passed |
| Automated backend tests | 93 of 93 passed |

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

- **PostgreSQL** holds all lasting data. Row locks and unique indexes prevent double assignments even if the application has a bug.
- **Redis** holds live positions, heartbeats and rate limits.
- **RabbitMQ** carries dispatch and notification events, with dead-letter queues.
- **The outbox** saves each event together with the change that caused it, so a crash cannot lose it.

[ARCHITECTURE.md](ARCHITECTURE.md) has the detailed diagram, the data model, failure handling and the trade-offs. The [project overview](docs/PROJECT_OVERVIEW.md) describes the modules and the API.

## Technology stack

| Area | Technology |
|---|---|
| Backend | Java 21, Spring Boot 3.5.16, Spring Security, Spring AI 1.1.8, springdoc-openapi 2.8.17 |
| Data | PostgreSQL 16 in Docker Compose and the automated tests, PostgreSQL 18.7 on Neon for the hosted demo; Flyway, JPA/Hibernate, JDBC |
| Messaging and live data | RabbitMQ 3 and Redis 7 locally; CloudAMQP and Upstash for the hosted demo |
| Frontend | React 19.3, TypeScript 7.1, Vite 8.4, Tailwind CSS 4.3, TanStack Query 5, Leaflet 1.9 |
| Tests | JUnit, Testcontainers 1.21, Vitest 5.1, Playwright 1.66 |
| Delivery | Docker Compose, nginx, GitHub Actions, Railway, Vercel |

## Project structure

```
src/main/java/com/tomato/   backend, one package per business area
src/main/resources/         application.yml and Flyway migrations (db/migration)
src/test/                   backend tests
frontend/src/               web app: pages, components, services, hooks, stores
frontend/e2e/               browser test of a whole delivery
simulator/simulate.mjs      load simulator with riders, restaurants and customers
evaluator/                  test evidence and demo programs
.github/workflows/          CI checks and deployment
docs/                       overview, phases and deployment guide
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

To play a whole delivery with demo accounts, use [demo mode](#demo-mode).

### Configuration

| Variable | Purpose | Default |
|---|---|---|
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | PostgreSQL (JDBC URL). `DATABASE_URL`, `DATABASE_USERNAME` and `DATABASE_PASSWORD` also work; Docker Compose uses these | local compose database |
| `REDIS_HOST`, `REDIS_PORT` | Redis | `localhost`, `6381` |
| `RABBITMQ_HOST`, `RABBITMQ_PORT`, `RABBITMQ_USERNAME`, `RABBITMQ_PASSWORD` | RabbitMQ | `localhost`, `5673` |
| `JWT_SECRET` | Signs access tokens; at least 32 bytes, or the app refuses to start | required |
| `PAYMENT_WEBHOOK_SECRET` | Verifies payment webhooks. `.env.example` has the value from the assignment; the production profile accepts that value only while `EVAL_ENABLED=true` | required |
| `PAYMENT_WEBHOOK_TOLERANCE` | Accepted age of a webhook signature | `5m` |
| `ORDER_AUTO_ACCEPT_ON_PAYMENT` | Payment moves the order to `ACCEPTED` by itself | `true` |
| `EVAL_ENABLED` | Enables `/api/eval/actors`, which the evaluator and the simulator need. Works in every profile, only when it is exactly `true` | `false` |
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
| `EVAL_ENABLED` | `true` for the simulator | `true` | `false`, except [during an evaluation](docs/DEPLOYMENT_GUIDE.md#evaluation-mode) |
| `PAYMENT_SANDBOX` | `true` | `true` | `false` |
| `WEB_DEMO_MODE` | optional | optional | `false` |
| Secrets | your own values in `.env` | own values; the webhook secret from the assignment | a secret store; a private webhook secret, except during an evaluation |
| HTTPS | not needed on localhost | recommended | required, in front of the web container |
| API port | open | internal network only | not published |

The production column lists the settings for live operation. The hosted demo uses test payments and demo mode instead.

## Demo mode

Demo mode makes it easy to play all roles. It does not replace the backend: accounts, orders, dispatch and tracking run through the real API.

| Simulated | How |
|---|---|
| People | "Create demo accounts" on the login page registers ordinary accounts with random passwords |
| Rider movement | The position is simulated, **not real GPS**, and sent to the real API |
| Payment | A sandbox answer, controlled by `PAYMENT_SANDBOX` on the backend |

A banner on every page says so. Turn it on with `WEB_DEMO_MODE=true` (Docker) or `VITE_DEMO_MODE=true` (development server); the backend needs `PAYMENT_SANDBOX=true`. The [web app guide](frontend/README.md#try-a-whole-delivery) walks through a whole delivery.

## Deployment and CI/CD

The demo is hosted on free plans:

| Part | Service | Connection |
|---|---|---|
| Web app | Vercel | calls the backend over HTTPS |
| Backend with the RabbitMQ consumers | Railway | [Dockerfile](Dockerfile), [railway.json](railway.json) |
| PostgreSQL | Neon | TLS, direct address |
| Redis GEO | Upstash | TLS |
| RabbitMQ | CloudAMQP | TLS |

- **CI:** [ci.yml](.github/workflows/ci.yml) runs the backend and frontend tests and the production build on every push and pull request.
- **CD:** [CD.yml](.github/workflows/CD.yml) is meant to deploy `main` to Railway and Vercel after CI has passed, and to check both addresses. **Pending:** it is written, but its first deployment has not been run yet.

`SPRING_PROFILES_ACTIVE=prod` turns on the [production settings](src/main/resources/application-prod.yml). The backend then refuses to start with weak or public secrets or an open CORS setting. `EVAL_ENABLED=true` switches on the evaluation endpoint and allows the public webhook secret of the assignment; the guide explains the [evaluation mode](docs/DEPLOYMENT_GUIDE.md#evaluation-mode).

The free allowances cover demos, not permanent hosting: Neon's free hours last about 16 days of continuous running a month. The [deployment guide](docs/DEPLOYMENT_GUIDE.md) has the limits, the setup, the variables and help with problems.

## API documentation

- **Hosted:** [Swagger UI](https://happy-joy-production-65e19941.up.railway.app/docs) with every schema and status code
- **Local:** http://localhost:8080/docs
- **Overview:** [main routes](docs/PROJECT_OVERVIEW.md#important-api-endpoints), with examples for login, orders, the signed payment webhook and errors

Every route except registration, login, the webhook, the documentation, the health check and, when it is on, the evaluation endpoint needs `Authorization: Bearer <token>`.

### Endpoints the assignment requires

The [contracts](docs/PROJECT_OVERVIEW.md#assignment-contracts) show the exact JSON of requests and answers.

| Route | Contract in short |
|---|---|
| `POST /api/eval/actors` | Creates riders, restaurants and customers with tokens. Exists only with `EVAL_ENABLED=true`, otherwise 404 |
| `POST /api/orders` with `Idempotency-Key` | 201 with the new order. 200 with the original order when repeated, 409 when the key is reused with other content |
| `POST /api/orders/{id}/status` | Moves the order on; any illegal change gets 409 |
| `GET /api/orders/{id}` | The order with `id`, `status`, `total` and details |
| `GET /api/orders/{id}/track` | Server-Sent Events with `orderId`, `riderId`, `lat`, `lng`, `etaMinutes`, `status` |
| `POST /api/payments/webhook` | Needs `X-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256>`; anything else gets 401 |
| `POST /api/riders/{id}/location` | GPS position, every 5 seconds |
| `GET` or `POST /api/riders/{id}/offers` | `{"offers":[{"offer_id":"…","order_id":"…"}]}`, open offers only |
| `POST /api/riders/{id}/offers/{offerId}/accept` | 200 once; expired, taken or beyond capacity gets 409 |
| `POST /api/support/ask` | Answer from the caller's own order data |

## Order lifecycle

`PLACED → ACCEPTED → READY → PICKED_UP → DELIVERED`, or `CANCELLED` before pickup.

Payment moves an order to `ACCEPTED`, the restaurant marks it `READY`, and the assigned rider picks it up and delivers it. Any other change is refused with `409`. The [state machine](docs/PHASE_1_IMPLEMENTATION.md#order-state-machine) shows who may do what.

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
  API->>PG: lock order, rider and offer, check, assign
```

- **Selection:** the nearest online rider with a fresh position and free capacity gets the offer.
- **Timeout:** after 30 seconds without an answer, or at once after a rejection, the next rider is asked.
- **Assignment:** one transaction locks the order, the rider and the offer, checks them again and assigns.
- **Capacity:** open offers count when a rider is chosen. On acceptance, the load grows only while it is below the capacity.
- **Last safeguard:** a unique index refuses a second rider for an order, and a database check refuses a load above the capacity.
- **Duplicate and late messages** have no effect, because the worker checks what the order needs now.

[Phase 1](docs/PHASE_1_IMPLEMENTATION.md#dispatch-through-rabbitmq) explains locking, retries, late acceptance and every error code.

## Testing

Latest results, all from 27 December 2026. There are three separate environments, and a result in one says nothing about the others:

| Environment | What ran there | Details |
|---|---|---|
| **Local** | All automated tests, load, faults and the browser test, with PostgreSQL 16, Redis 7 and RabbitMQ 3 in Docker | [QA report](QA_REPORT.md) |
| **Cloud integration** | The backend on a local computer, connected to Neon, Upstash and CloudAMQP: service tests and one delivery through the API | [Phase 2](docs/PHASE_2_CLOUD_INTEGRATION.md) |
| **Hosted** | Railway and Vercel: health, security, CORS and page checks. **Pending:** a complete delivery, the evaluation endpoint, a valid webhook and load | [Phase 3](docs/PHASE_3_DEPLOYMENT.md), [phase 4](docs/PHASE_4_INTEGRATION_TESTING.md) |

| Suite | Environment | Command | Result |
|---|---|---|---|
| Backend | Local | `./mvnw test` | 93 of 93; 8 optional cloud tests are skipped |
| Cloud services | Cloud integration | see [phase 2](docs/PHASE_2_CLOUD_INTEGRATION.md#tests) | 8 of 8 |
| Frontend unit tests | Local | `cd frontend && npm test` | 25 of 25 |
| Browser test, whole delivery | Local | `cd frontend && npm run e2e` | 25 of 25 steps |
| Payment webhook security | Local | `./mvnw test -Dtest=PaymentTest`, and the program below | 25 of 25 in the QA round |
| Dispatch simulator | Local | see [below](#dispatch-simulator) | passed |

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

**These are results from a test environment, not guaranteed production capacity.** The whole stack and the simulator shared one laptop (8 CPU threads, 7.4 GB of memory for Docker), with one instance of each service. Timings vary between runs. A full day of 50,000 orders, thousands of riders, several application instances and long runs have not been tested.

In separate tests, Redis, RabbitMQ, PostgreSQL and the application were each stopped and started again, and waiting orders continued by themselves. During a Redis outage, ordering works but tracking and dispatch pause.

## Known limitations

- **Payment provider:** none is connected. Payments come from signed test events or the sandbox.
- **Hosting:** the public demo has one backend instance on a free plan, so it is not highly available and may pause when free hours run out. A complete delivery has not been run there yet.
- **Evaluation of the hosted demo:** the evaluation endpoint and the webhook secret of the assignment work locally with the production profile. They have not been tested on the hosted demo yet, and must first be [switched on](docs/DEPLOYMENT_GUIDE.md#evaluation-mode) there.
- **HTTPS:** the hosted demo has it. The Docker setup has no TLS of its own, and browsers share GPS only over HTTPS or on localhost.
- **Rider movement:** simulated in demo mode. Real GPS on physical phones has not been tested.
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
- **Webhooks:** HMAC-SHA256 over the timestamp and the raw body, compared in constant time. Signatures more than five minutes old or in the future are refused, and each event ID counts once.
- **Idempotency:** a unique key per customer prevents duplicate orders; a unique event ID prevents duplicate payments.
- **Rate limits:** on registration, login and AI support.
- **Secrets:** read from environment variables only. `.env` is ignored by Git, and `.env.example` contains no real secrets.
- **Production profile:** stops at startup when a secret is weak or public, or CORS is open. The only exception is the webhook secret of the assignment while `EVAL_ENABLED=true`.
- **Evaluation mode:** while `EVAL_ENABLED=true`, anyone can create accounts without a login. With the public webhook secret, anyone can also sign payment events; no real money is involved. In the production profile the log then shows a warning. Switch it off after the evaluation.

For live operation, switch off `EVAL_ENABLED` and `PAYMENT_SANDBOX`, replace the webhook secret, add HTTPS and stop publishing the API port. The [QA report](QA_REPORT.md#8-production-configuration-review) has the full list.

## Documentation

- [Architecture](ARCHITECTURE.md): diagram, data model, trade-offs
- [Project Overview](docs/PROJECT_OVERVIEW.md)
- [Phase 1 — Implementation](docs/PHASE_1_IMPLEMENTATION.md)
- [Phase 2 — Cloud Integration](docs/PHASE_2_CLOUD_INTEGRATION.md)
- [Phase 3 — Deployment](docs/PHASE_3_DEPLOYMENT.md)
- [Phase 4 — Integration Testing](docs/PHASE_4_INTEGRATION_TESTING.md)
- [Deployment Guide](docs/DEPLOYMENT_GUIDE.md)

### QA and evaluator evidence

- [Evidence index](evaluator/README.md): each requirement with its result and the raw output
- [QA report](QA_REPORT.md): test conditions, results, fixed bugs and open points
- [Dispatch run](evaluator/evidence/1-dispatch/dispatch-exact.txt) and [fault run](evaluator/evidence/1-dispatch/dispatch-faults.txt): full simulator output and database checks
- [Web app guide](frontend/README.md)

## License

No license has been chosen, so no permission to reuse, change or distribute this code is granted.
