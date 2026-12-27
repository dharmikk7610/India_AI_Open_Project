# Deployment guide

Puts the Tomato demo online with free plans only, and explains how updates are deployed. The results of the existing deployment are in [phase 3](PHASE_3_DEPLOYMENT.md).

| Part | Service |
|---|---|
| Web app | Vercel Hobby |
| Backend, including the RabbitMQ consumers | Railway Free |
| PostgreSQL | Neon Free |
| Redis with GEO search | Upstash Free |
| RabbitMQ | CloudAMQP Little Lemur |

Payment processing currently uses sandbox/mock functionality. No real-money payment gateway or settlement integration is configured.

## Free limits

Checked on 27 December 2026. Providers can change them at any time.

| Service | Free allowance | What Tomato needs | Enough? |
|---|---|---|---|
| Railway Free | $5 of usage every month, 0.5 GB of memory. No card. At $5 the services stop until the next month | About $3.70 for 30 days, measured idle: see the [calculation](#expected-railway-usage) | Yes, with little room |
| Neon Free | 100 compute hours, 1 GB of storage and 5 GB of outgoing traffic a month | The smallest size uses 0.25 per hour, so 720 hours need 180. About 1.2 GB of traffic | **No: about 400 hours, or 16 days** |
| Upstash Free | 500,000 commands a month, 250 MB | 170,000 to 340,000 when idle, depending on how commands inside scripts are counted, plus those of active riders | Yes, for demos |
| CloudAMQP Little Lemur | 1 million messages a month, 20 connections, 100 queues | A few messages per order, 2 connections or fewer, 4 queues | Yes |
| Vercel Hobby | 100 GB of traffic a month, for personal, non-commercial projects | Below 1 GB for a demo | Yes, if non-commercial |

Railway also gives new accounts a one-time $5 trial for 30 days. The Free plan starts after it.

**The backend does not sleep by itself.** Railway puts a free service to sleep only when it sends nothing for 5 to 10 minutes. Tomato constantly checks its database for work, so it stays awake and keeps using the free hours of Neon.

**Neon is therefore the limit:** its 100 free compute hours last about 400 hours, or 16 days of continuous running. After that, Neon stops the database until the next billing month. To make the free plan last:

- after a demo, open the Railway service, choose the active deployment and **Remove** it;
- before the next demo, choose **Redeploy** and wait until the health check passes.

Do not use an online "keep awake" service. It is not needed.

**Avoiding costs:** none of the five plans above needs a payment card. Without a card, a service stops at its limit instead of charging you.

### Expected Railway usage

Calculated from local measurements of the production image, idle, for 30 days without a stop:

| Resource | Measured | Price | Per month |
|---|---|---|---|
| Memory | about 0.33 GB | $10 per GB | $3.30 |
| CPU | 0.016 vCPU | $20 per vCPU | $0.32 |
| Outgoing traffic | 2.4 GB | $0.05 per GB | $0.12 |
| **Total** | | | **about $3.70** |

Visitors add CPU and traffic. Running 16 days costs about $2. A Redis service on Railway would add an estimated $0.10 to $0.20. RabbitMQ on Railway would not fit: it needs too much memory. Railway's processors differ from the test computer, so check the real usage after a day.

## Before you start

- The code must be on GitHub, with the CI run passing.
- Create accounts at Neon, Upstash, CloudAMQP, Railway and Vercel.
- Use the Singapore region wherever you can choose, so that the services are close together. Railway's Free plan does not let you choose; its trial does.

## 1. Neon

1. Create a new, empty project for the demo. PostgreSQL 16, 17 or 18 is fine; 16 and 18 were tested.
2. Open **Connect**, turn **Connection pooling** off and copy the address.
3. Rewrite it for Java:
   - start with `jdbc:postgresql://`;
   - move the user name and password into `DB_USERNAME` and `DB_PASSWORD`;
   - write `channelBinding=require` instead of `channel_binding=require`.

4. In Neon's SQL editor, create a user for the application and use it for `DB_USERNAME` and `DB_PASSWORD`:

   ```sql
   create role tomato_app login password '<long random password>';
   grant usage, create on schema public to tomato_app;
   ```

The tables are created on the first start. Nothing is ever deleted by the migrations.

## 2. Upstash

1. Create a Redis database.
2. Copy the TCP address that starts with `rediss://` into `REDIS_URL`.

Alternative: a Redis service inside the Railway project. It has no command limit, but its memory uses Railway's $5. Use its private address (`redis://…railway.internal:6379`).

Redis Cloud's free plan is not recommended: it has no TLS, so the password would cross the internet unencrypted.

## 3. CloudAMQP

1. Create an instance with the plan **Little Lemur**.
2. Copy the "AMQP URL" that starts with `amqps://` into `RABBITMQ_URL`.

The exchanges, queues and dead-letter queues are created on the first start. A free instance without any message for two months is deleted.

## 4. Railway

1. Create a project from the GitHub repository. Leave the root directory empty. [railway.json](../railway.json) selects the Dockerfile and the health check.
2. Enter the [variables for Railway](#railway-backend-service). Use `https://example.invalid` for `CORS_ALLOWED_ORIGINS` until step 6.
3. Under **Settings → Networking**, generate a domain. Its target port must be the port in the log line `Tomcat started on port`.
4. Deploy, then open `https://<service>.up.railway.app/actuator/health/readiness`. It must show `UP`, which includes the database, Redis and RabbitMQ.

If the app stops with "Unsafe production settings", the message names the variable to correct.

## 5. Vercel

1. Import the same repository and set the **Root Directory** to `frontend`. [vercel.json](../frontend/vercel.json) sets the build, the page routing and the security headers.
2. Enter the [variables for Vercel](#vercel-frontend-project), then deploy.

The security policy allows only backends under `*.up.railway.app`. For another domain, change `connect-src` in `vercel.json`.

## 6. Connect the two

Set `CORS_ALLOWED_ORIGINS` on Railway to the exact Vercel address and redeploy. Preview deployments have other addresses and cannot reach the backend.

## 7. Check the deployment

| # | Check | How |
|---|---|---|
| 1 | Web app opens, and a refresh on an inner page works | Open `/customer/orders`, press F5 |
| 2 | Backend answers over HTTPS | `/actuator/health/liveness` |
| 3 | Neon, Redis and RabbitMQ are connected | `/actuator/health/readiness` shows `UP` |
| 4 | Registration and login | Create an account, log out, log in |
| 5 | Protected pages | The customer cannot open `/admin/dashboard`; `/api/orders` without a token gives 401 |
| 6 | Order | "Create demo accounts", then order as the customer |
| 7 | Sandbox payment | Pay with the simulated payment; the restaurant sees the order as accepted |
| 8 | READY | Restaurant marks the order ready |
| 9 | RabbitMQ dispatch and Redis GEO | The rider on duty gets an offer within a few seconds |
| 10 | Accept | The rider accepts; the admin page shows one assignment |
| 11 | No second acceptance, no late acceptance | Accept again: 409. Let another offer run out: it disappears after 30 s |
| 12 | Live tracking | The customer's map moves without a refresh. Keep it open for more than 15 minutes: it reconnects by itself |
| 13 | Webhook protection | A POST to `/api/payments/webhook` without a signature gives 401 |
| 14 | Evaluation endpoint is off, unless [switched on](#evaluation-mode) | A POST to `/api/eval/actors` gives 404 |
| 15 | Login limit per visitor | 61 quick wrong logins from one network give 429, while another network can still log in |
| 16 | AI support | Answers with source "AI", or the fallback |
| 17 | After Remove and Redeploy | Orders are still there, and a waiting order is dispatched |

On the existing deployment, checks 1, 2, 3, 13 and 14 have passed, and 4 and 5 in part. The others need test accounts and an order, and have not been run online yet.

## Environment variables

Placeholders only. Enter real values in the Railway and Vercel dashboards, never in a file in this repository. For local development, use [.env.example](../.env.example) instead. To test the cloud services from your computer, keep the values in `.env.cloud`, which Git ignores.

### Railway: backend service

| Variable | Value | Notes |
|---|---|---|
| `SPRING_PROFILES_ACTIVE` | `prod` | **Required.** Turns on the production settings and the startup checks |
| `DB_URL` | `jdbc:postgresql://<neon host without -pooler>/<database>?sslmode=require&channelBinding=require` | Neon's direct address. The pooled one does not suit migrations |
| `DB_USERNAME` | `tomato_app` | A user of its own, not `neondb_owner`: see [Neon](#1-neon) |
| `DB_PASSWORD` | `<password of that user>` | |
| `REDIS_URL` | `rediss://default:<password>@<host>:<port>` | `rediss`, with two s, means TLS |
| `RABBITMQ_URL` | `amqps://<user>:<password>@<host>/<virtual host>` | `amqps` means TLS. CloudAMQP shows this as "AMQP URL" |
| `JWT_SECRET` | `<random, at least 32 characters>` | `openssl rand -hex 32` |
| `PAYMENT_WEBHOOK_SECRET` | `<another random value, at least 32 characters>` | The public value of the assignment is accepted only in [Evaluation mode](#evaluation-mode) |
| `CORS_ALLOWED_ORIGINS` | `https://<project>.vercel.app` | Exact address without a slash at the end. Several are separated by commas; `*` is refused |
| `ADMIN_EMAIL` | `<admin address>` | The account is created on the first start |
| `ADMIN_PASSWORD` | `<at least 12 characters>` | Used only on the first start; changing it later has no effect |
| `PAYMENT_SANDBOX` | `true` | Customers can simulate payments. Without it, no order can be paid in the demo |
| `JAVA_TOOL_OPTIONS` | `-XX:+UseSerialGC -XX:TieredStopAtLevel=1 -Xmx170m -XX:MaxMetaspaceSize=170m -XX:ReservedCodeCacheSize=40m -Xss512k` | Keeps the app inside 512 MB |
| `AI_API_KEY`, `AI_MODEL` | `<key>`, `<model>` | Optional. Without a key, support answers come from order data |

Railway sets `PORT` itself. Leave `EVAL_ENABLED` out, except during an evaluation.

#### Evaluation mode

The assignment asks for `POST /api/eval/actors` and for `PAYMENT_WEBHOOK_SECRET=whsec_aiopen_r2_test` on the deployment. The production profile allows both only with `EVAL_ENABLED=true`, which is off by default.

1. On Railway, set `EVAL_ENABLED=true` and `PAYMENT_WEBHOOK_SECRET=whsec_aiopen_r2_test`, then deploy. Only `true` switches it on; any other value leaves it off.
2. Check that the log shows the warning `EVAL_ENABLED is on` and that the [example request](PROJECT_OVERVIEW.md#evaluation-actors) gives 200.
3. For the full request with 100 riders, also set `SPRING_APPLICATION_JSON` as below. The request makes about 550 round trips to the database, and the simulator waits 20 seconds at most. In a local test with an artificial delay of 123 ms per round trip, it took 67.5 s without this setting and 14.9 s with it. The time on Railway has not been measured.

   ```json
   {"spring.jpa.properties.hibernate.jdbc.batch_size":"100","spring.jpa.properties.hibernate.order_inserts":"true"}
   ```

4. After the evaluation, first set `PAYMENT_WEBHOOK_SECRET` back to a private value, then remove `EVAL_ENABLED` and `SPRING_APPLICATION_JSON`, and deploy once. The request must give 404. With the public secret still in place, the backend refuses to start.

While it is on, anyone who knows the address can create up to 2,000 accounts of each kind per request and act as them, without logging in. Anyone can also sign payment events for orders whose ID and total they know; payments are only simulated. The accounts stay in the database afterwards, and their tokens remain valid for 12 hours.

**Pending:** evaluation mode was tested locally with the production profile. It has not been tested on Railway yet.

Optional settings, with their production defaults:

| Variable | Default | Purpose |
|---|---|---|
| `API_DOCS_ENABLED` | `true` | `false` hides `/docs` |
| `DATABASE_POOL_SIZE` | `8` | Database connections |
| `DISPATCH_OUTBOX_POLL_MS` | `1000` | How often new events are sent to RabbitMQ. Lower is faster but uses more database traffic |
| `LOCATION_OFFLINE_SWEEP_MS` | `15000` | How often silent riders are marked offline. Lower uses more Redis commands |
| `DISPATCH_WORKERS`, `DISPATCH_WORKERS_MAX` | `2`, `4` | RabbitMQ consumers |
| `CLIENT_IP_HEADER` | `X-Real-IP` | Header in which the host passes the visitor's address |

### Vercel: frontend project

Everything here is visible in the browser, so it must never contain a secret.

| Variable | Value | Notes |
|---|---|---|
| `VITE_API_BASE_URL` | `https://<service>.up.railway.app` | No slash at the end. Redeploy after changing it |
| `VITE_DEMO_MODE` | `true` | One-click demo accounts and simulated rider GPS |

## CI and CD

```mermaid
flowchart LR
  P[Push to main] --> CI[CI: backend and frontend jobs]
  CI -- a job fails --> S[Nothing is deployed]
  CI -- all pass --> L[CD: find what changed]
  L --> R[Railway, then health check]
  L --> V[Vercel, then site check]
```

**CI** ([ci.yml](../.github/workflows/ci.yml)) tests every push and pull request. **CD** ([CD.yml](../.github/workflows/CD.yml)) starts when CI has passed on `main`:

- It deploys the commit that CI tested, and only the parts that changed since the last successful deployment. Changes to Markdown files deploy nothing.
- Before deploying, it checks that the secrets belong to the service and the project behind the public addresses.
- One deployment runs at a time. Pull requests never deploy.
- The run fails when a build, Railway's health check or the final check of an address fails.

**CD has not run yet.** Its first deployment still has to be confirmed.

### Setting it up

1. Add these repository secrets under **Settings → Secrets and variables → Actions**:

   | Secret | Where it comes from |
   |---|---|
   | `RAILWAY_TOKEN` | Railway project, Settings, Tokens. It must be a project token; an account token does not work |
   | `RAILWAY_SERVICE_ID` | ID of the backend service |
   | `VERCEL_TOKEN` | Vercel account settings, Tokens |
   | `VERCEL_ORG_ID` | ID of the Vercel team or account |
   | `VERCEL_PROJECT_ID` | Vercel project settings |

2. In Railway, open the backend service, then **Settings → Source**, and disable automatic deployments. Otherwise every push is deployed twice, and once without waiting for CI.
3. For Vercel, `git.deploymentEnabled` in [vercel.json](../frontend/vercel.json) turns off its own deployments of `main`.

### Deploying by hand

If the automation fails, first look at the failed step under **Actions** on GitHub. **Re-run failed jobs** repeats it. Otherwise:

| Part | In the dashboard | From the repository root |
|---|---|---|
| Backend | Open the service, press `Ctrl` + `K` and choose **Deploy Latest Commit** | `railway up --service <service id>` |
| Web app | Open the last deployment and choose **Redeploy** | `vercel deploy --prod` |

The Vercel command starts in the repository root, because the project's Root Directory is already `frontend`. To go back to an earlier version, redeploy that version in the dashboard.

## Verify the backend

```bash
curl https://<service>.up.railway.app/actuator/health
```

A healthy backend answers 200 with `"status":"UP"`.

| Address | Meaning |
|---|---|
| `/actuator/health/liveness` | The application runs |
| `/actuator/health/readiness` | It also reaches PostgreSQL, Redis and RabbitMQ |

A start takes about a minute. To check the connection between both parts, log in on the web app with a made-up email. "Email or password is incorrect" comes from the backend, so the connection works.

## If something fails

| Problem | Likely cause |
|---|---|
| Every request gives `502 Application failed to respond` | The target port of the public address differs from the port in the log line `Tomcat started on port`. If that line is missing, the application stopped: see the last error in the log |
| Login gives 405, or pages show the start page instead of data | `VITE_API_BASE_URL` has no `https://`. Correct it and redeploy |
| Chrome reports a CORS error | `CORS_ALLOWED_ORIGINS` is not exactly the address in the browser. Deploy the change after saving it |
| The Vercel build stops with a message about `VITE_API_BASE_URL` | The address is missing, has no `https://`, or has a path |
| Log: `Could not resolve placeholder` | The named variable is missing |
| Log: `password authentication failed` | `DB_USERNAME` or `DB_PASSWORD` is wrong |
| Log: `WRONGPASS` or `Unable to connect to Redis` | `REDIS_URL` is wrong or outdated |
| Log: `ACCESS_REFUSED` | `RABBITMQ_URL` is wrong or outdated |
| CD: "not the service behind" or "not the project behind" | The ID in the GitHub secret belongs to another service or project |
| CD: "Railway refused the request" | `RAILWAY_TOKEN` is not a project token of that project |
| Everything is deployed twice | Railway's automatic deployments are still on |
| Web app shows "Cannot reach the server" | `VITE_API_BASE_URL` is wrong, or `CORS_ALLOWED_ORIGINS` is not exactly the Vercel address |
| Start stops at the database | The Neon address still contains `-pooler` or `channel_binding`, or the free hours are used up |
| Start stops at Redis | The address starts with `redis://` instead of `rediss://` |
| Railway restarts the app again and again | Out of memory: check `JAVA_TOOL_OPTIONS` |
| Orders stay at "Finding a rider" | No rider on duty near the restaurant, or RabbitMQ is not connected. After an interruption, allow about half a minute |

## Credentials

- Keep real values only in the dashboards of the services, in GitHub secrets and in ignored local files.
- Replace a credential as soon as someone else may have seen it, and replace all of them before real use. After a change, update the variable in Railway and deploy it.
- The admin password is used only on the first start. Changing `ADMIN_PASSWORD` later has no effect on the existing account.
