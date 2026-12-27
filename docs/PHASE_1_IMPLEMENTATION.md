# Phase 1: implementation

**Status: complete and tested locally.** This document describes the application as it is in the code. There was no separate report for this phase, so it was written from the code, the README and the [QA report](../QA_REPORT.md) of 27 December 2026.

Payment processing currently uses sandbox/mock functionality. No real-money payment gateway or settlement integration is configured.

| Topic | Code | Tests |
|---|---|---|
| Accounts and roles | [auth](../src/main/java/com/tomato/auth), [SecurityConfig](../src/main/java/com/tomato/infrastructure/SecurityConfig.java) | [AuthTest](../src/test/java/com/tomato/AuthTest.java): 9 |
| Orders, statuses, idempotency | [order](../src/main/java/com/tomato/order) | [OrderTest](../src/test/java/com/tomato/order/OrderTest.java): 13, [OrderStatusTest](../src/test/java/com/tomato/order/OrderStatusTest.java): 1 |
| Rider location, Redis GEO | [location](../src/main/java/com/tomato/location) | [LocationTest](../src/test/java/com/tomato/LocationTest.java): 5 |
| Dispatch and assignment | [dispatch](../src/main/java/com/tomato/dispatch) | [DispatchTest](../src/test/java/com/tomato/dispatch/DispatchTest.java): 18 |
| Live tracking and ETA | [tracking](../src/main/java/com/tomato/tracking) | [TrackingTest](../src/test/java/com/tomato/tracking/TrackingTest.java): 5, [EtaCalculatorTest](../src/test/java/com/tomato/tracking/EtaCalculatorTest.java): 2 |
| Payment webhook | [payment](../src/main/java/com/tomato/payment) | [PaymentTest](../src/test/java/com/tomato/payment/PaymentTest.java): 9 |
| AI support | [supportai](../src/main/java/com/tomato/supportai) | [SupportTest](../src/test/java/com/tomato/SupportTest.java): 6 |
| API contract and production settings | [infrastructure](../src/main/java/com/tomato/infrastructure) | [ApiContractTest](../src/test/java/com/tomato/ApiContractTest.java): 3, [WebAppApiTest](../src/test/java/com/tomato/WebAppApiTest.java): 10, production settings: 12 |

Together 93 tests; all passed locally, with PostgreSQL 16, Redis 7 and RabbitMQ 3 in containers.

## Authentication and roles

- Passwords are hashed with BCrypt. Login returns a signed JWT (HS256) that is valid for two hours and holds the user, the role and the profile.
- Roles: `CUSTOMER`, `RESTAURANT`, `RIDER`, `ADMIN`. Nobody can register as an admin; that account is created from the settings on the first start.
- The role is checked on every route and ownership on every record. Identity always comes from the token, never from a request body.
- Registration, login and AI support have rate limits. Login is limited per address and per account.

## Order state machine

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

Admins may make each of these changes too, under the same conditions.

- **Acceptance:** by default a successful payment accepts the order. With `ORDER_AUTO_ACCEPT_ON_PAYMENT=false` the restaurant does it, which is still impossible before payment.
- **Cancellation:** customers can cancel until acceptance, restaurants until `READY`, admins until pickup. Open offers are cancelled, the rider's capacity is freed, and a paid order becomes `REFUND_PENDING`.
- **Retries:** setting the status an order already has returns `200` and changes nothing. Any other change gets `409 ILLEGAL_TRANSITION`.

## Idempotent order creation

The client sends an `Idempotency-Key`. A unique constraint on customer and key makes the second insert impossible, even for simultaneous requests:

- the same key with the same content returns the original order with `200`;
- the same key with other content gets `409`;
- without a key, the order is created, but a retry creates another one.

The web app keeps one key per cart, so a double click or a retry after a lost connection cannot create a second order.

## Rider location and Redis GEO

A ping is one Lua script in Redis: it updates the GEO index, the heartbeat and the latest position, and publishes to live trackers. PostgreSQL is not touched. `last_seen_at` is written in one batch every 15 seconds, so 1,000 riders cause 200 Redis calls per second and one database batch per 15 seconds, instead of 200 database writes per second.

Riders without a ping for 60 seconds are removed from the index and marked `OFFLINE`. Searches check the heartbeat too, so a stale rider is never picked between sweeps. If Redis loses its data, riders whose stored `last_seen_at` is older than 90 seconds are marked `OFFLINE` as well.

In production the offline check runs every 15 seconds instead of 5, to save Redis commands.

## Dispatch through RabbitMQ

The README shows the whole sequence in a [diagram](../README.md#dispatch-architecture).

- **Selection:** riders must be online, have a heartbeat younger than 60 seconds, have spare capacity, and not have been offered this order before. The nearest wins; at equal distance, the one with more spare capacity. Open offers count towards capacity, so riders are not offered more than they can carry.
- **Timeout:** an offer is valid for 30 seconds (`DISPATCH_OFFER_TTL`). It writes an outbox event that becomes due when the offer expires. The wait is stored in PostgreSQL, so a restart cannot lose it. A rejection triggers the next search at once.
- **Nobody free:** the search repeats with exponential backoff (1 to 15 seconds) and a radius that grows from 3 to 12 km. After 25 failed searches the order is marked `FAILED`, the restaurant is notified, and an admin can restart dispatch.
- **Lost events:** the outbox publisher marks an event as sent only after RabbitMQ confirms it. Messages that keep failing go to a dead-letter queue, and a reconciler requeues any waiting order that nothing is scheduled to move on.

### Atomic assignment

Accepting an offer is one transaction ([OfferService.accept](../src/main/java/com/tomato/dispatch/OfferService.java)):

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

## Live tracking with SSE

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

## Payment webhook verification

The provider signs `<unix seconds>.<raw body>` with HMAC-SHA256. The [API examples](PROJECT_OVERVIEW.md#payment-webhook) show a request and every answer.

- The signature is compared in constant time against the raw bytes, before the body is parsed.
- Signatures with a time more than five minutes in the past or future are refused with `401` (`PAYMENT_WEBHOOK_TOLERANCE`).
- Each event ID is stored once under a unique constraint. A replay within the five minutes gets `200` with `duplicate` and changes nothing, also when copies arrive at the same moment.
- The amount must equal the order total; otherwise the event is recorded as rejected and gets `422`.
- The event record, the payment and the order change are saved in one transaction.

In the local QA round, 25 of 25 payment tests passed. 50 simultaneous copies of one event gave one payment and 49 duplicates.

## AI support

```bash
curl -X POST localhost:8080/api/support/ask -H 'Authorization: Bearer <jwt>' -H 'Content-Type: application/json' \
  -d '{"order_id":"<uuid>","question":"Where is my order?"}'
```

The model gets five read-only tools: `getOrderDetails`, `getOrderStatus`, `getRiderLocation`, `getOrderETA` and `getDelayInformation`. It has no tool that changes anything.

- **Ownership:** checked before the model is called and again inside every tool, using the caller's identity from the token. No prompt can reach someone else's order.
- **Grounding:** an answer given without a successful tool call is thrown away. The response also carries the `facts` read directly from the system.
- **Fallback:** without a key, or when the provider fails or takes longer than 20 seconds, the answer is built from the same facts and marked `"source": "FALLBACK"`.

Delay reasons are calculated from recorded timestamps, not by the model. Each stage is compared with its expected duration and the largest overrun is reported with evidence and a confidence. The model only puts the result into words. Admins can read it at `GET /api/admin/orders/{id}/delay`.

A live test with the free model `nvidia/nemotron-3.5-super-vl:free` gave 6 of 7 answers from the model, all based on order data, and one safe fallback. The default model, `openai/gpt-4o-mini`, was not tested because the account had no credits. See the [answers](../evaluator/evidence/3-ai-support/ai-live-answers.txt).

## Test results

All results in this section are local. None of them was measured on the hosted demo.

### Dispatch under load

100 riders with capacity 2 and 300 orders in 2 minutes, on one laptop:

| | Normal run | With 3,790 duplicate events and a 5 s RabbitMQ stop |
|---|---|---|
| Orders assigned and delivered | 300 of 300 | 300 of 300 |
| Double assignments, capacity violations | 0, 0 | 0, 0 |
| Expired offers accepted | 0 of 19 attempts | 0 of 15 attempts |

The README has the [timings and test conditions](../README.md#performance-and-reliability). A full day of 50,000 orders, thousands of riders and several application instances have not been load-tested.

### Other results

| Test | Result | Evidence |
|---|---|---|
| QA round, all modules | 175 of 175 | [QA report](../QA_REPORT.md) |
| Outages of Redis, RabbitMQ, PostgreSQL and the application | 9 of 9 | [chaos-all.json](../evaluator/evidence/5-outages/chaos-all.json) |
| Live tracking load | 200 streams, 4,000 of 4,000 updates, P95 64 ms | [QA report](../QA_REPORT.md#5-regression-after-the-last-fixes) |
| Whole delivery in Chrome with four roles | 25 of 25 steps | [Browser evidence](../evaluator/evidence/6-browser/) |

The first audit found 11 bugs, and all were fixed. The [QA report](../QA_REPORT.md#9-bugs-fixed-in-the-first-audit-retested-now) lists them.

## Known limits of this phase

See [Known limitations](../README.md#known-limitations).
