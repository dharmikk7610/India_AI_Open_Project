# Phase 4: integration testing

**Status: partly complete.**

| Part | State |
|---|---|
| Web app and API contract | Complete |
| Whole delivery in the browser, web app and API on different addresses | Complete, locally |
| Hosted web app reaches the hosted backend | Complete |
| Whole delivery on the hosted setup | **Pending.** It needs test accounts and a test order |
| Assignment endpoints on the hosted backend | **Pending.** See [the table](#assignment-endpoints) |
| Continuous integration (CI) | Complete |
| Continuous deployment (CD) | **Pending.** The workflow is written and its scripts are tested, but it has not deployed anything yet |

PASS and FAIL below were executed. The environments are separate, and a PASS in one does not count for another:

| Name | Meaning |
|---|---|
| Local | A temporary copy of the backend with the web app on another origin, in Chrome, with the rules of `vercel.json`; PostgreSQL 16, Redis and RabbitMQ in Docker |
| Cloud integration | The backend on a local computer, connected to Neon (PostgreSQL 18.7), Upstash and CloudAMQP: [phase 2](PHASE_2_CLOUD_INTEGRATION.md) |
| Hosted | The public addresses on Railway and Vercel |

## Assignment endpoints

The [contracts](PROJECT_OVERVIEW.md#assignment-contracts) show requests and answers. "Production profile, local" is the current code with `SPRING_PROFILES_ACTIVE=prod` and local services.

| Endpoint | Automated tests, local | Production profile, local | Cloud integration | Hosted |
|---|---|---|---|---|
| `POST /api/eval/actors` | PASS | PASS with `EVAL_ENABLED=true`; 404 without it or with another value | Off: 404 | Off: 404. Switched on: NOT TESTED |
| `POST /api/orders` with `Idempotency-Key` | PASS | PASS | Order PASS; repeated key NOT TESTED | NOT TESTED |
| `GET /api/riders/{id}/offers` | PASS | PASS | PASS | NOT TESTED |
| `POST /api/payments/webhook`, private secret | not used | PASS | PASS | Unsigned and wrongly signed requests refused: PASS. Valid webhook: NOT TESTED |
| `POST /api/payments/webhook`, secret of the assignment | PASS | PASS with `EVAL_ENABLED=true`; without it, the backend refuses to start | Refused: 401, private secret in use | Refused: 401, private secret in use. In evaluation mode: NOT TESTED |
| `GET /api/orders/{id}/track` | PASS | PASS | PASS | Invalid token refused: PASS. Stream: NOT TESTED |

The simulator also ran against the production profile, locally with PostgreSQL 18, on 27 December 2026: 100 riders and 300 orders in 2 minutes. All 300 orders were delivered, 287 of them assigned within the 2 minutes. There were no double assignments or capacity violations, and 0 of 24 late acceptances succeeded. `READY` to first offer took 1.3 s (P50) and 4.3 s (P95), measured by the backend.

## Backend and frontend integration

The web app has one place for the backend address, one Axios client and one module per backend area. Live tracking is the only direct `fetch`, because `EventSource` cannot send an `Authorization` header.

All 39 API calls were compared automatically with the OpenAPI document of the hosted backend. Every method and path exists, every field of the matching TypeScript types exists, and no required field is missing.

| Module | Contract | Local, in the browser | Hosted |
|---|---|---|---|
| Authentication | PASS | PASS | Refusals PASS; successful login NOT TESTED |
| Restaurants | PASS | PASS | NOT TESTED |
| Menu | PASS | PASS (add, remove, validation) | NOT TESTED |
| Cart | No API of its own; reads menu and restaurant | PASS | NOT TESTED |
| Orders | PASS | PASS (create, status, filter, rating) | NOT TESTED |
| Payments (sandbox) | PASS | PASS (failed, then successful) | NOT TESTED |
| Riders and offers | PASS | PASS (duty, position, accept, pickup, delivery) | NOT TESTED |
| Rejecting an offer in the web app | PASS | NOT TESTED | NOT TESTED |
| Live tracking | PASS | PASS (position and ETA without reload) | NOT TESTED |
| Admin pages | PASS | PASS (all seven pages) | NOT TESTED |
| Admin "search again for a rider" | PASS | NOT TESTED | NOT TESTED |
| Support | PASS | PASS, answered from order data without an AI key | NOT TESTED |

## Authentication flow

1. Registration or login returns a token, which the browser keeps in `sessionStorage`. It ends with the tab.
2. Every request sends it as `Authorization: Bearer`. No cookies are used, and the token never appears in an address.
3. The role decides which pages are shown. The backend checks every request again.
4. When the backend refuses the current token, the user returns to the login page with a reason.

| Check | Local | Hosted |
|---|---|---|
| Registration, customer | PASS (201, then dashboard) | An empty request gets the backend's validation error (400); a real registration was not made |
| Registration, restaurant and rider, through the demo accounts | PASS | NOT TESTED |
| Restaurant registration through the form with a map pin | NOT TESTED | NOT TESTED |
| Login | PASS | NOT TESTED with a real account |
| Wrong login | PASS | PASS: "Email or password is incorrect" |
| Duplicate email | PASS | NOT TESTED |
| Session after a refresh | PASS | NOT TESTED |
| Refused token leads to the login page | PASS | NOT TESTED |
| Protected pages without a login | PASS | PASS |
| Customer opening an admin page | PASS, sent back | NOT TESTED |
| Faked admin session in the browser | NOT TESTED | PASS: an empty page frame, no data |

## Demo mode and real API mode

Both modes use the real backend. Demo mode replaces the people, not the system.

| | `VITE_DEMO_MODE=false` | `VITE_DEMO_MODE=true` |
|---|---|---|
| API calls, accounts, orders, dispatch, tracking stream | Real | Real |
| Login page | Normal login | Also "Create demo accounts" |
| Rider position | GPS of the device | **Simulated**, then sent to the real API |
| Notice | None | A banner on every page |

- "Create demo accounts" registers five ordinary accounts in the real database: a customer, a rider and three restaurants with menus. They are not removed automatically.
- Payments are simulated through `PAYMENT_SANDBOX` on the backend, independently of demo mode.
- A failed request shows an error, never sample data.

The hosted web app runs in demo mode.

## Whole delivery

`npm run e2e` plays one delivery in Chrome with four roles in four tabs. It passed 25 of 25 steps locally, most recently on 27 December 2026 with the web app and the API on different origins:

| Area | Steps covered |
|---|---|
| Accounts | Demo accounts, form validation, wrong password, admin login, role protection, refused token |
| Order creation | Delivery location, search, cart, checkout |
| Payment sandbox | A failed payment, then a successful one |
| Dispatch | Restaurant marks the order ready, the rider gets and accepts the offer |
| Rider tracking and SSE | Assignment, position and ETA appear without a reload; the simulated rider moves on the map |
| Delivery | Pickup, delivery, rating, order history |
| Support | Answer from live order data |
| Other | Menu editing, every other page, phone layouts of 12 pages, offline behaviour, map changes |

## CORS investigation

After the first Vercel deployment, registration and login failed. The causes were found one after the other:

1. **Wrong address.** `VITE_API_BASE_URL` had no `https://`, so the browser treated it as a path on the Vercel site. Login requests got 405. Reading requests got the start page with status 200, and pages then stopped with an error.
2. **Origin not allowed.** With the address corrected, Chrome sent the preflight request to Railway and got 403 without `Access-Control-Allow-Origin` (`PreflightMissingAllowOriginHeader`). Spring Security's CORS filter refused it before authentication, because `CORS_ALLOWED_ORIGINS` still held a placeholder.

A local copy with the same wrong value gave the same error in Chrome. With the right value, the preflight gave 200 and the registration 201.

**Result on the hosted site, 27 December 2026, 16:16 UTC, in Chrome:** the preflight gives 200 for the Vercel origin, the login form shows the backend's own answer (401), and an empty registration gets the backend's validation error (400).

The backend needed no code change. Three changes in the web app make such mistakes visible earlier:

| Change | Effect |
|---|---|
| [apiOrigin.ts](../frontend/src/utils/apiOrigin.ts) checks the address | Spaces and trailing slashes are removed; the build stops when the address has no `https://`, has a path, or is missing on Vercel |
| [client.ts](../frontend/src/services/api/client.ts) refuses web pages as data | A wrong address gives a clear error instead of a broken page |
| [errors.ts](../frontend/src/services/api/errors.ts) | A timeout has its own message |

They are tested, but were not part of the hosted build of 27 December, 15:29 UTC.

## Browser testing and production validation

| Check on the hosted site | Result |
|---|---|
| Login, registration and error pages; redirects of protected pages | PASS |
| Form validation | PASS |
| Layout at 1280 and 390 pixels | PASS |
| Requests from other origins refused | PASS |
| Secrets in the published files | None found |
| Dashboards, ordering, payment, tracking and admin pages | NOT TESTED, need accounts |

These checks ran locally:

| Automated check | Result |
|---|---|
| Frontend unit tests | 25 of 25: 13 earlier tests and 12 for the changes above |
| TypeScript and production build | PASS |

Not tested anywhere: Firefox, Safari, physical phones and real GPS.

## CI/CD automation

### Continuous integration

[ci.yml](../.github/workflows/ci.yml) runs on every push and pull request, with two independent jobs:

| Job | What it does |
|---|---|
| `backend` | `./mvnw test` with Java 21; Testcontainers starts PostgreSQL, Redis and RabbitMQ |
| `frontend` | `npm ci`, unit tests, type check and production build |

The latest run on `main` (commit `7b40eba`) passed both jobs. Later runs are listed under **Actions** on GitHub.

### Continuous deployment: pending

[CD.yml](../.github/workflows/CD.yml) starts when a CI run on `main` ends successfully. It deploys the tested commit to Railway and Vercel, then checks both addresses. The [deployment guide](DEPLOYMENT_GUIDE.md#ci-and-cd) explains it.

| Check | Result |
|---|---|
| Workflow syntax, with actionlint and shellcheck | PASS |
| Its scripts, with real commits and simulated failures | 23 of 23 |
| Its health checks against the hosted backend and web app | PASS |
| A deployment with the real GitHub secrets | **NOT TESTED** |

Until the first successful run, the hosting services deploy each push to `main` by themselves, without waiting for CI.

## Still to do

1. Run the first deployment through CD and confirm it.
2. Switch on [evaluation mode](DEPLOYMENT_GUIDE.md#evaluation-mode) and call each assignment endpoint on the hosted backend.
3. Run a whole delivery on the hosted setup, including live tracking for more than 15 minutes.
4. Test on real phones with real GPS.
5. Test Firefox and Safari.
