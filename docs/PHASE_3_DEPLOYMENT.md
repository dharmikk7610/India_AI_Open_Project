# Phase 3: deployment

**Status: deployed as a public demo.** Backend and web app are online, healthy and connected. A complete delivery has not been run on the hosted setup yet, so this phase does not prove that the whole order workflow works online.

| | Address | State on 27 December 2026 |
|---|---|---|
| Backend | https://happy-joy-production-65e19941.up.railway.app (API only: the address itself has no page and answers 401) | Readiness `UP` |
| Health check | https://happy-joy-production-65e19941.up.railway.app/actuator/health | `UP` |
| API documentation | https://happy-joy-production-65e19941.up.railway.app/docs | Online |
| Web app | https://tomato-ivory.vercel.app | Online |

Payment processing currently uses sandbox/mock functionality. No real-money payment gateway or settlement integration is configured.

## Docker configuration

The [Dockerfile](../Dockerfile) builds the backend with Maven, then copies only the application into a Java 21 runtime image. It runs as a normal user, not root. [railway.json](../railway.json) selects this Dockerfile, checks `/actuator/health/liveness` for up to 300 seconds after a deployment, and restarts the service after a failure.

The image was tested locally with the production profile before it was deployed:

| Test | Result |
|---|---|
| Image build without any cache | under 3 minutes |
| 512 MB and 1 CPU, with a non-administrator role on PostgreSQL 18 | starts in 35 s; 313 to 333 MB in use |
| TLS to PostgreSQL, Redis and RabbitMQ | all connections encrypted |
| Whole delivery in the browser, web app and API on different HTTPS addresses, with the rules from `vercel.json` | 25 of 25 steps |
| Second acceptance of an offer | refused (409) |
| Evaluation endpoint / unsigned webhook / no token / foreign origin | 404 / 401 / 401 / 403 |
| Start with the public webhook secret and open CORS | refused, with the names of both settings |
| Restart of the backend | ready after 28 s, orders kept |
| `READY` to first offer | 0.7 to 1.0 s |

## Railway backend

One instance, built from the GitHub repository, with the production profile. All results below were measured from outside on 27 December 2026, 13:16 to 13:35 UTC, without creating data.

### Availability

| Check | Status | Time | Content type | Response | Result |
|---|---|---|---|---|---|
| `/actuator/health` | 200 | 1.53 s | actuator JSON | `UP`, groups liveness and readiness | PASS |
| `/actuator/health/liveness` | 200 | 1.02 s | actuator JSON | `UP` | PASS |
| `/actuator/health/readiness` | 200 | 1.33 s | actuator JSON | `UP` | PASS |
| `/v3/api-docs` | 200 | 4.51 s, first request | JSON | OpenAPI 3.1, "Tomato API" | PASS |
| `/docs` | 302, then 200 | 1.80 s | HTML | Swagger UI | PASS |
| HTTPS certificate | | | | TLS 1.3, valid until 24 February 2027 | PASS |
| HTTP to HTTPS | 301 | | | Redirects to the HTTPS address | PASS |

Neon runs PostgreSQL 18.7; Docker Compose and the automated tests use PostgreSQL 16.

The specification lists 38 paths with 44 operations.

### Services behind it

| Service | Evidence | Result |
|---|---|---|
| Neon PostgreSQL | Readiness includes it; 8 open sessions; 6 of 6 migrations; a login attempt searched the database and was answered correctly | PASS |
| Upstash Redis | Readiness includes it | PASS |
| CloudAMQP RabbitMQ | 1 connection with TLS and a 15 s heartbeat; 3 consumers; all queues empty, including the dead-letter queues | PASS |
| Writing data, GEO search and dispatch on Railway | Needs test data | NOT TESTED |

### Security

| Check | Evidence | Result |
|---|---|---|
| Protected routes without a token | 9 of 9 routes: 401 `UNAUTHORIZED` | PASS |
| Invalid tokens | Garbage, a forged admin token with a wrong signature, and an unsigned admin token (`alg: none`): 401 | PASS |
| Malformed `Authorization` header | No scheme, Basic, empty Bearer: 401 | PASS |
| Token in the address | Refused on `/api/orders`; an invalid one is refused on the tracking route | PASS |
| Wrong login | 401, with the same text for an unknown email and a wrong password; only the unknown email was tried | PASS |
| Successful login | Needs an account | NOT TESTED |
| Role limits with real tokens | Needs accounts | NOT TESTED |
| Webhook without, with a malformed or with a wrong signature | 401 `INVALID_SIGNATURE` | PASS |
| Webhook signed with the public test secret | 401, so a private secret is in use | PASS |
| Valid webhook, duplicates | Not allowed in this test | NOT TESTED |
| Evaluation endpoint | 404, and not in the specification | PASS |
| Actuator | Only health is public. `env`, `heapdump`, `metrics`, `prometheus`, `loggers` and others: 401 | PASS |
| `/.env`, configuration files | 401, no content | PASS |
| Error messages | Short JSON. No stack trace, class name or secret in any response | PASS |
| Unusual methods | TRACE 400; PATCH and DELETE without a token 401; PUT on health 405 | PASS |
| Security headers | HSTS, `nosniff`, `X-Frame-Options: DENY`, no caching | PASS |
| CORS, foreign origins | 403 for three other origins | PASS |
| CORS, web app | Allowed since 16:16 UTC, checked in Chrome | PASS |
| Login limit per visitor on Railway | Needs many logins from two networks | NOT TESTED |

**Meaning for the evaluation:** the version checked here supported neither the evaluation endpoint nor the public webhook secret, and the assignment asks for both. Later code allows both in the production profile while `EVAL_ENABLED=true`. This has not been tested on the hosted backend yet. See [Evaluation mode](DEPLOYMENT_GUIDE.md#evaluation-mode).

The API documentation is public by choice. `API_DOCS_ENABLED=false` hides it.

### Speed

Measured from one computer in India. No load test was run on the hosted setup.

| Requests | Average | Minimum | Maximum | Errors |
|---|---|---|---|---|
| 10 sequential, `/actuator/health` | 1,607 ms | 986 ms | 4,274 ms | 0 |
| 10 sequential, `/actuator/health/liveness` | 841 ms | 374 ms | 3,205 ms | 0 |
| 10 sequential, `/v3/api-docs` | 1,219 ms | 508 ms | 5,102 ms | 0 |
| 5 concurrent, `/actuator/health` | 7,439 ms | 2,078 ms | 26,830 ms | **1 of 5** |

The concurrent check was repeated because of that error: 20 requests to the application, in groups of 5, gave 0 errors. The first run did not record the kind of error, so its cause is unknown. It was not a 502 or 503. Connection setup from the test computer also varied, by up to 2.4 s.

Time spent after the connection was open, 5 sequential requests each:

| Answered by | Time |
|---|---|
| Railway's entry point in Singapore, without the application | 82 to 150 ms |
| The application, without any service | 523 to 703 ms |
| The application, checking PostgreSQL, Redis and RabbitMQ | 1,146 to 1,463 ms |

The application therefore adds about 0.45 s even when it does almost nothing. A likely reason is that it runs in a region far from Singapore; limited CPU on the free plan is another. Railway's dashboard shows the region.

## Vercel frontend

Vercel builds the folder `frontend` with the rules in [vercel.json](../frontend/vercel.json): page routing, security headers and caching. Checked on 27 December 2026, 15:02 to 15:41 UTC:

| Check | Result |
|---|---|
| HTTPS with TLS 1.3, HTTP redirect | PASS |
| Login page usable after 1.75 s; 134 of 134 assets found | PASS |
| Inner pages opened directly or refreshed; unknown address | PASS |
| 9 addresses at 1280 and 390 pixels: no blank page, sideways scrolling or console error | PASS |
| Private values in the published files, source maps | None |

## Production environment variables

Names only; the [deployment guide](DEPLOYMENT_GUIDE.md#environment-variables) explains each one.

- **Railway, required:** `SPRING_PROFILES_ACTIVE`, `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `REDIS_URL`, `RABBITMQ_URL`, `JWT_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `CORS_ALLOWED_ORIGINS`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `PAYMENT_SANDBOX`, `JAVA_TOOL_OPTIONS`
- **Railway, optional:** `AI_API_KEY`, `AI_MODEL`; `EVAL_ENABLED` only during an evaluation
- **Vercel:** `VITE_API_BASE_URL`, `VITE_DEMO_MODE`

With `SPRING_PROFILES_ACTIVE=prod`, the backend refuses to start when a secret is weak or public, or when CORS is open. The webhook secret of the assignment is allowed only while `EVAL_ENABLED=true`.

## CORS

The web app and the API have different addresses, so the backend must allow the web app by name in `CORS_ALLOWED_ORIGINS`.

- It covers `/api/**` for exact HTTPS addresses only. `*` is refused, and cookies are not used.
- Allowed methods: GET, POST, PUT, DELETE. Allowed headers: `Authorization`, `Content-Type`, `Idempotency-Key`, `Last-Event-ID`.
- `/actuator/health` and `/v3/api-docs` have no CORS on purpose. They can be opened directly, but not read by scripts of another site.
- Vercel's preview deployments have other addresses, so they cannot reach the backend.

## Deployment issues and their resolutions

| Issue | Cause | Resolution | Verified |
|---|---|---|---|
| Every request to the backend gave `502 Application failed to respond` (12:58 to 13:03 UTC) | The public address pointed to another port than the one Tomato listens on. The application itself was running | Target port set to 8080 in Railway | Yes, 13:16 UTC |
| Requests from the web app went to Vercel and gave 405; reading requests got the start page instead of data | `VITE_API_BASE_URL` was entered without `https://` | Address corrected, new build | Yes, 15:33 UTC |
| Chrome reported CORS errors for registration and login | `CORS_ALLOWED_ORIGINS` still held a placeholder | Set to the Vercel address | Yes, 16:16 UTC, in Chrome on the hosted site |

[Phase 4](PHASE_4_INTEGRATION_TESTING.md#cors-investigation) describes the last two in detail.

## Current limitations

- **Not run online:** a complete delivery, the evaluation endpoint, a valid payment webhook, live tracking through Railway, GEO search and dispatch. Railway's documentation limits streams to 15 minutes, after which the app reconnects; some Railway users report delayed events.
- **One backend instance on a free plan.** A restart or deployment can interrupt the service for about a minute. There is no guaranteed availability.
- **Free hours.** Neon's allowance lasts about 16 days of continuous running a month.
- **Speed.** Each request takes about 0.5 s or more on the server, and ordering needs many round trips to Neon in Singapore.
- **Client address.** The login limit per visitor depends on `X-Real-IP` from Railway, which was not checked online.
- **Phones.** Real phones with real GPS were not tested. In demo mode the rider's movement is simulated.
- **One unexplained failure.** 1 of 5 simultaneous health requests failed once; 20 further requests had no error.
- **API documentation gap.** `POST /api/orders` answers 201, but the list of status codes shows 200.

## Requirements for live operation

- A payment provider with refunds and settlement
- Paid plans with backups, monitoring and alerts, and at least two backend instances
- Token revocation and a password reset
- A rider app that works in the background, and a map tile provider
- `PAYMENT_SANDBOX=false` and `VITE_DEMO_MODE=false`
- Rotation of all credentials before real use
