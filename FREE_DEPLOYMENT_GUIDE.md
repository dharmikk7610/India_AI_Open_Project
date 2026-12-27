# Free deployment guide

Puts the Tomato demo online with free plans only.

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
| Railway Free | $5 of usage every month, 0.5 GB of memory. No card. At $5 the services stop until the next month | About $3.70 for 30 days, measured idle: see the [calculation](PRODUCTION_READINESS_REPORT.md#expected-railway-usage) | Yes, with little room |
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

1. Create a project from the GitHub repository. Leave the root directory empty. [railway.json](railway.json) selects the Dockerfile and the health check.
2. Enter the variables from [DEPLOYMENT_ENV_TEMPLATE.md](DEPLOYMENT_ENV_TEMPLATE.md). Use `https://example.invalid` for `CORS_ALLOWED_ORIGINS` until step 6.
3. Under **Settings → Networking**, generate a domain.
4. Deploy, then open `https://<service>.up.railway.app/actuator/health/readiness`. It must show `UP`, which includes the database, Redis and RabbitMQ.

If the app stops with "Unsafe production settings", the message names the variable to correct.

## 5. Vercel

1. Import the same repository and set the **Root Directory** to `frontend`. [vercel.json](frontend/vercel.json) sets the build, the page routing and the security headers.
2. Enter `VITE_API_BASE_URL` and `VITE_DEMO_MODE`, then deploy.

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
| 14 | Evaluation endpoint is off | A POST to `/api/eval/actors` gives 404 |
| 15 | Login limit per visitor | 61 quick wrong logins from one network give 429, while another network can still log in |
| 16 | AI support | Answers with source "AI", or the fallback |
| 17 | After Remove and Redeploy | Orders are still there, and a waiting order is dispatched |

Run this checklist after the first deployment; it has not been run online yet. Checks 12 and 15 depend on Railway's network, so only the online run can confirm them.

## If something fails

| Problem | Likely cause |
|---|---|
| Web app shows "Cannot reach the server" | `VITE_API_BASE_URL` is wrong, or `CORS_ALLOWED_ORIGINS` is not exactly the Vercel address |
| Start stops at the database | The Neon address still contains `-pooler` or `channel_binding`, or the free hours are used up |
| Start stops at Redis | The address starts with `redis://` instead of `rediss://` |
| Railway restarts the app again and again | Out of memory: check `JAVA_TOOL_OPTIONS` |
| Orders stay at "Finding a rider" | No rider on duty near the restaurant, or RabbitMQ is not connected. After an interruption, allow about half a minute |
