# Environment variables for deployment

Placeholders only. Enter real values in the Railway and Vercel dashboards, never in a file in this repository. For local development, use [.env.example](.env.example) instead. To test the cloud services from your computer, keep the values in `.env.cloud`, which Git ignores.

## Railway: backend service

| Variable | Value | Notes |
|---|---|---|
| `SPRING_PROFILES_ACTIVE` | `prod` | **Required.** Turns on the production settings and the startup checks |
| `DB_URL` | `jdbc:postgresql://<neon host without -pooler>/<database>?sslmode=require&channelBinding=require` | Neon's direct address. The pooled one does not suit migrations |
| `DB_USERNAME` | `tomato_app` | A user of its own, not `neondb_owner`: see the [guide](FREE_DEPLOYMENT_GUIDE.md#1-neon) |
| `DB_PASSWORD` | `<password of that user>` | |
| `REDIS_URL` | `rediss://default:<password>@<host>:<port>` | `rediss`, with two s, means TLS |
| `RABBITMQ_URL` | `amqps://<user>:<password>@<host>/<virtual host>` | `amqps` means TLS. CloudAMQP shows this as "AMQP URL" |
| `JWT_SECRET` | `<random, at least 32 characters>` | `openssl rand -hex 32` |
| `PAYMENT_WEBHOOK_SECRET` | `<another random value, at least 32 characters>` | The public test value is refused |
| `CORS_ALLOWED_ORIGINS` | `https://<project>.vercel.app` | Exact address without a slash at the end. Several are separated by commas; `*` is refused |
| `ADMIN_EMAIL` | `<admin address>` | The account is created on the first start |
| `ADMIN_PASSWORD` | `<at least 12 characters>` | Used only on the first start; changing it later has no effect |
| `PAYMENT_SANDBOX` | `true` | Customers can simulate payments. Without it, no order can be paid in the demo |
| `JAVA_TOOL_OPTIONS` | `-XX:+UseSerialGC -XX:TieredStopAtLevel=1 -Xmx170m -XX:MaxMetaspaceSize=170m -XX:ReservedCodeCacheSize=40m -Xss512k` | Keeps the app inside 512 MB |
| `AI_API_KEY`, `AI_MODEL` | `<key>`, `<model>` | Optional. Without a key, support answers come from order data |

Railway sets `PORT` itself. Do not set `EVAL_ENABLED`: the production profile keeps the evaluation endpoint off.

Optional settings, with their production defaults:

| Variable | Default | Purpose |
|---|---|---|
| `API_DOCS_ENABLED` | `true` | `false` hides `/docs` |
| `DATABASE_POOL_SIZE` | `8` | Database connections |
| `DISPATCH_OUTBOX_POLL_MS` | `1000` | How often new events are sent to RabbitMQ. Lower is faster but uses more database traffic |
| `LOCATION_OFFLINE_SWEEP_MS` | `15000` | How often silent riders are marked offline. Lower uses more Redis commands |
| `DISPATCH_WORKERS`, `DISPATCH_WORKERS_MAX` | `2`, `4` | RabbitMQ consumers |
| `CLIENT_IP_HEADER` | `X-Real-IP` | Header in which the host passes the visitor's address |

## Vercel: frontend project

Everything here is visible in the browser, so it must never contain a secret.

| Variable | Value | Notes |
|---|---|---|
| `VITE_API_BASE_URL` | `https://<service>.up.railway.app` | No slash at the end. Redeploy after changing it |
| `VITE_DEMO_MODE` | `true` | One-click demo accounts and simulated rider GPS |
