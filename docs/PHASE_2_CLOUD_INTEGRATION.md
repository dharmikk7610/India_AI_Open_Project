# Phase 2: cloud integration

Tomato was connected to the existing Neon, Upstash and CloudAMQP services on 27 December 2026. It ran on a local computer with the production profile. Nothing was deployed during this phase.

**Status: complete.** All three services were verified with the production image, which was deployed afterwards: see [phase 3](PHASE_3_DEPLOYMENT.md). The results below come from the backend on the local computer, connected to the cloud services. **They are not results of the hosted demo on Railway.**

Payment processing currently uses sandbox/mock functionality. No real-money payment gateway or settlement integration is configured.

## Services

| Service | Connected | Encryption | Delay from the test computer |
|---|---|---|---|
| Neon, PostgreSQL 18.7, Singapore | Yes | TLS with channel binding | 94 ms |
| Upstash Redis | Yes | TLS, certificate checked | 37 ms |
| CloudAMQP Little Lemur | Yes | TLS, certificate checked | 40 ms |

Tomato uses its own database user, `tomato_app`. It owns the tables but cannot create users or databases. Neon's `neondb_owner` is not used by the application.

## Environment variables

Required: `SPRING_PROFILES_ACTIVE=prod`, `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `REDIS_URL`, `RABBITMQ_URL`, `JWT_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `CORS_ALLOWED_ORIGINS`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `PAYMENT_SANDBOX`, `JAVA_TOOL_OPTIONS`.

Optional: `AI_API_KEY`, `AI_MODEL`. They were left out of these tests.

The [deployment guide](DEPLOYMENT_GUIDE.md#environment-variables) explains each one. The real values are only in the local file `.env.cloud`, which Git ignores.

## Tests

### Services, through Tomato's own classes: 8 of 8 passed

| Service | Checked |
|---|---|
| PostgreSQL | 6 migrations; create, read, update and delete through the repositories; rollback of a failed transaction |
| Redis | PING; the location script with GEOADD, heartbeat, expiry and PUBLISH; a subscriber receives it; GEOSEARCH in distance order; riders go offline and are removed by the scheduled script |
| RabbitMQ | Exchanges and queues; publisher confirms; persistent messages; an unacknowledged message is delivered again; four attempts, then the dead-letter queue; unreadable messages go there directly |

To repeat them, with no other instance connected:

```bash
./mvnw test -Dtest=CloudServicesTest -Dcloud.tests=true
```

They are skipped in normal test runs.

### Production image in 512 MB and 1 CPU: passed

| # | Step | Result |
|---|---|---|
| 1 | Backend startup | 53 s, 309 MB of memory |
| 2–4 | PostgreSQL with migrations, Redis, RabbitMQ | Readiness `UP` |
| 5–6 | Registration and order | 201 |
| 7 | Signed payment webhook | Accepted once. Unsigned, or signed with the public test secret: 401 |
| 8 | Restaurant marks `READY` | 200 |
| 9 | RabbitMQ dispatch | Offer after 2.6 s. Two extra copies of the event were sent, and one offer resulted |
| 10 | Redis GEO search | The nearer of two riders got the offer |
| 11 | Assignment | Accepted once. A second acceptance gives 409; the other rider gets 403 |
| 12 | Live tracking | Status, assignment, position and ETA events arrived |

| Also checked | Result |
|---|---|
| RabbitMQ connection silently lost for 12 s | Reconnected by itself; offer 34 s after `READY` |
| Restart | Ready after 56 s. The earlier order was unchanged |
| Two riders on one order, riders over capacity | None |
| Queues afterwards | All empty, including the dead-letter queues |
| Evaluation endpoint | 404 |
| Server with an untrusted certificate | Refused for Redis and RabbitMQ |
| Secrets in the application logs | None found |

### Normal test suite

91 passed. The 8 cloud tests were skipped, as intended.

## Code changes

No application code had to change. The production profile already supported all three services. Added: [CloudServicesTest](../src/test/java/com/tomato/CloudServicesTest.java).

## Compatibility

- **Acknowledgements:** Spring acknowledges each message after the work is saved. RabbitMQ sees explicit acknowledgements, so a crash cannot lose a message. The application code does not call them itself.
- **PostgreSQL 18:** Flyway warns that it has not been tested with this version. All migrations worked.
- **Neon and TLS:** Neon ends TLS at its own entry point, so the database itself reports an unencrypted session. The connection to Neon is encrypted.

## Data

The database had no tables before. No table was dropped, truncated or reset. At the end of this phase it had the 6 migrations, 9 accounts (8 test accounts and the admin) and 2 delivered test orders.

## TLS configuration

| Service | Setting |
|---|---|
| Neon | `sslmode=require` and `channelBinding=require` in `DB_URL`. Channel binding detects a server placed in between |
| Upstash | `REDIS_URL` starts with `rediss://`; the certificate is checked |
| CloudAMQP | `RABBITMQ_URL` starts with `amqps://`; the certificate is checked |

## Problems and resolutions

| Problem | Resolution |
|---|---|
| Neon shows a `postgresql://` address for its connection pool, which Java and the migrations cannot use as it is | Use the direct address, rewritten for JDBC. The [guide](DEPLOYMENT_GUIDE.md#1-neon) has the steps |
| Neon's standard user has far more rights than the application needs | A separate user, `tomato_app` |
| After a network cut, RabbitMQ kept giving messages to the dead connection until its 60-second heartbeat ended | The production profile uses a 15-second heartbeat. Nothing was lost in either case |
| Frequent checks would use up the free Redis commands and database traffic | The production profile checks for silent riders every 15 s and for new events every second |

## Remaining cloud limitations

- **Distance:** placing an order took 2 to 3 s in this test, because each request needs many round trips to Neon in Singapore. The time on Railway depends on its region and has not been measured.
- **Free hours:** Neon covers about 16 days of continuous running a month. See the [free limits](DEPLOYMENT_GUIDE.md#free-limits).
- **Single services:** the free plans have no guaranteed availability.
- **Not tested with the cloud services:** load, and AI answers.
