# Production readiness report

Checked on 27 December 2026, for a public demo on Vercel, Railway, Neon, Upstash and CloudAMQP.

**Status: ready for a partial free deployment**, as a public demo with about 16 days of running time a month. The production image passed its tests locally, including a run against the real Neon, Upstash and CloudAMQP services: see the [integration report](PHASE_2_INTEGRATION_REPORT.md). It has not been hosted yet.

**Scope:** demonstration with test payments. Serving real customers also needs the items under [Requirements for live operation](#requirements-for-live-operation). Payment processing currently uses sandbox/mock functionality. No real-money payment gateway or settlement integration is configured.

## What the free plans allow

| Limit | Effect |
|---|---|
| Neon gives 100 compute hours a month. Tomato keeps the database awake | About 400 hours, or 16 days, of running a month. Then the database stops until the next month |
| Railway Free includes $5 of usage a month and 0.5 GB of memory | About $3.70 for a whole month, so it fits, with little room for more |
| Free plans have no guaranteed availability and only one instance | A redeploy or crash interrupts the demo for about half a minute or more |

Taking the backend offline between demos solves the first two. The [deployment guide](FREE_DEPLOYMENT_GUIDE.md) explains how.

## Expected Railway usage

Calculated from local measurements of the production image, idle, for 30 days without a stop:

| Resource | Measured | Price | Per month |
|---|---|---|---|
| Memory | about 0.33 GB | $10 per GB | $3.30 |
| CPU | 0.016 vCPU | $20 per vCPU | $0.32 |
| Outgoing traffic | 2.4 GB | $0.05 per GB | $0.12 |
| **Total** | | | **about $3.70** |

Visitors add CPU and traffic. Running 16 days costs about $2. A Redis service on Railway would add an estimated $0.10 to $0.20. RabbitMQ on Railway would not fit: it needs too much memory. Railway's processors differ from the test computer, so check the real usage after a day.

## Test results

All of these were run on 27 December 2026 on one computer.

| Test | Result |
|---|---|
| Backend tests | 91 of 91; 8 more run only against the cloud services, and passed |
| Frontend unit tests and type check | 13 of 13, no type errors |
| Image build without any cache | under 3 minutes |
| Production image in 512 MB and 1 CPU, with a non-administrator role on PostgreSQL 18 | starts in 35 s; 313 to 333 MB in use |
| TLS to PostgreSQL, Redis and RabbitMQ | all connections encrypted |
| Whole delivery in the browser, web app and API on different HTTPS addresses, with the rules from `vercel.json` | 25 of 25 steps |
| Second acceptance of an offer | refused (409) |
| Evaluation endpoint / unsigned webhook / no token / foreign origin | 404 / 401 / 401 / 403 |
| Start with the public webhook secret and open CORS | refused, with the names of both settings |
| Restart of the backend | ready after 28 s, orders kept |
| RabbitMQ cut off for 12 s during a delivery | the order waited and was offered 34 s after `READY`; no order had two riders |

`READY` to first offer took 0.7 to 1.0 s in normal operation with the production settings.

The interruption test led to one improvement. After a network cut, the broker kept giving messages to the dead connection until its 60-second heartbeat ended, which delayed dispatch. The production profile now uses 15 seconds. Nothing was lost in either case.

## To verify after deployment

Not tested yet:

- Railway's proxy, Vercel, and the distance from Railway to Neon, Upstash and CloudAMQP.
- Live tracking through Railway. Its documentation allows streams of up to 15 minutes, after which the app reconnects. Some users report delayed events.
- The client address in `X-Real-IP` on Railway, which the login limit depends on.
- Real phones with real GPS on the hosted site.
- Load on the hosted setup. The [QA report](QA_REPORT.md) covers local load only.

## Security

| Topic | State |
|---|---|
| Secrets | Only in environment variables. The backend refuses short or public values |
| Evaluation endpoint | Off in the production profile and cannot be turned on |
| CORS | Exact HTTPS addresses only |
| Webhook | Signature, time limit and replay protection unchanged |
| Login limit | Per visitor and per account |
| Browser | Content security policy from `vercel.json` |
| Database TLS | Encrypted, with channel binding to detect an interposed server |

Demo accounts are ordinary accounts with random passwords, created by each visitor. Their data stays in the database.

## Requirements for live operation

- A payment provider with refunds and settlement
- Paid plans with backups, monitoring and alerts, and at least two backend instances
- Token revocation and a password reset
- A rider app that works in the background, and a map tile provider
- `PAYMENT_SANDBOX=false` and `VITE_DEMO_MODE=false`
