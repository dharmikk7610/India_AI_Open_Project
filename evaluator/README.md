# Evaluator evidence

Results of the final test round on 27 December 2026, on one laptop with 8 CPU threads and 7.4 GB of memory for Docker. The full account is in [QA_REPORT.md](../QA_REPORT.md), and the project README explains the [setup](../README.md#environment-setup), [architecture](../README.md#architecture), [API](../README.md#api-documentation) and [dispatch design](../README.md#dispatch-architecture).

**Status: ready for demonstration and staging.** Every requirement below was tested, including dispatch under load, duplicate events and service outages. [Scope of this round](#scope-of-this-round) lists what live operation still needs and what was not tested.

## Checklist

| Requirement | Result | Evidence |
|---|---|---|
| 100 riders, 300 orders, 2 minutes | 300 of 300 assigned and delivered | [dispatch-exact.txt](evidence/1-dispatch/dispatch-exact.txt) |
| No double assignment | 0 | Same file, section DATABASE |
| No rider over capacity | 0; at most 2 orders at once, capacity 2 | Same file |
| No expired offer accepted | 0 of 19 attempts | Same file |
| Duplicate events and a broker stop | 3,790 duplicates and a 5 s RabbitMQ stop: 300 of 300 delivered, 0 double assignments, up to 43 s of delay | [dispatch-faults.txt](evidence/1-dispatch/dispatch-faults.txt) |
| State of the whole database after all tests | 0 double assignments, 0 overloads, 0 late acceptances | [database-final.txt](evidence/1-dispatch/database-final.txt) |
| Dispatch, rider and tracking rules | 32 of 32, including 5 AI support tests | [dispatch.json](evidence/1-dispatch/dispatch.json) |
| Payment webhook security | 25 of 25: 10 here and 15 in the API tests (`PAY-…`) | [pay.json](evidence/2-payments/pay.json), [api.json](evidence/4-functional/api.json) |
| AI support with a live model | 6 of 7 answers from the model, all based on order data; 1 safe fallback. Each question asked once, with a free model | [ai-live-answers.txt](evidence/3-ai-support/ai-live-answers.txt) |
| AI support without a model | Fallback from order data | [ai-fallback-answers.txt](evidence/3-ai-support/ai-fallback-answers.txt) |
| API, login, orders, payments, admin | 74 of 74 | [api.json](evidence/4-functional/api.json) |
| Backend test suite | 83 of 83 | [backend-suite.txt](evidence/4-functional/backend-suite.txt) |
| Redis, RabbitMQ, PostgreSQL and app outages | 9 of 9 | [chaos-all.json](evidence/5-outages/chaos-all.json) |
| Web app in Chrome, all roles, three screen sizes | 42 of 42 | [results and screenshots](evidence/6-browser/) |
| Queue contents before, during and after the tests | Saved | [7-queues](evidence/7-queues/) |

The files are unedited copies of the test output. [SHA256SUMS.txt](evidence/SHA256SUMS.txt) lists their checksums. In the folder `evidence`, `sha256sum -c SHA256SUMS.txt` checks them.

## Repeat the dispatch evaluation

The backend must run with `EVAL_ENABLED=true`; `.env.example` has it off. The original run used port 8088; the default is 8080, so adjust `--url` if you changed `APP_PORT`. From the project folder, in PowerShell:

```powershell
# optional: admin login, for server-side percentiles
Get-Content .env | ForEach-Object { if ($_ -match '^(ADMIN_EMAIL|ADMIN_PASSWORD)=(.*)$') { Set-Item "env:$($matches[1])" $matches[2] } }

node simulator/simulate.mjs --url http://localhost:8080 --riders 100 --orders 300 --duration 120

Get-Content evaluator/demo/verify.sql | docker exec -i tomato-postgres-1 psql -U tomato -d tomato -v since="'5 minutes'"
```

The run takes about two and a half minutes and adds test records. The SQL file only reads.

The [program used for the fault test](evidence/1-dispatch/fault-test-program/) is included for reference. It stops RabbitMQ, so use it only where that is safe. Its paths are specific to the test computer.

## Scope of this round

Not included or not tested:

- Refunds are only marked as pending. No real payment provider is connected.
- No HTTPS, hosted deployment or second app instance was tested.
- Physical phones, real GPS, Firefox and Safari were not tested.
- The default AI model, `openai/gpt-4o-mini`, was not tested; the live test used `nvidia/nemotron-3.5-super-vl:free`.
- An order is not reassigned automatically if its rider disappears after accepting it.
- Route batching and surge-aware assignment, both optional in the brief, are not built.
