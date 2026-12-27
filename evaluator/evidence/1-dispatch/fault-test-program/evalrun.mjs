// Exact evaluator scenario; argument: name, and 'faults' to inject duplicate events and a RabbitMQ stop.
import { execFileSync, spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { docker, sql, env, ROOT, sleep } from './lib.mjs'
const [, , name, mode] = process.argv, OUT = `${ROOT}/qa-evidence/`; const t0 = sql('select now()'); const online = sql(`select count(*) from riders where availability_status='ONLINE'`)
const sim = spawn(process.execPath, [ROOT + '/simulator/simulate.mjs', '--url', 'http://localhost:8088', '--riders', '100', '--orders', '300', '--duration', '120'], { env: { ...process.env, ADMIN_EMAIL: env.ADMIN_EMAIL, ADMIN_PASSWORD: env.ADMIN_PASSWORD } })
let out = '', code = null; sim.stdout.on('data', (d) => out += d); sim.stderr.on('data', (d) => out += d); const end = new Promise((r) => sim.on('exit', (c) => { code = c; r() }))
const faults = { duplicates: 0, routed: 0, orders: 0 }
if (mode === 'faults') {
  const h = { authorization: 'Basic ' + Buffer.from(env.RABBITMQ_USERNAME + ':' + env.RABBITMQ_PASSWORD).toString('base64'), 'content-type': 'application/json' }, seen = new Set(); let stopped = false; const s = Date.now()
  while (code === null && Date.now() - s < 125000) {
    if (!stopped && Date.now() - s > 50000) { stopped = true; faults.rabbit_stopped_at_s = 50; docker('stop', '-t', '2', 'tomato-rabbitmq-1'); await sleep(5000); docker('start', 'tomato-rabbitmq-1'); faults.rabbit_restarted_after_ms = Date.now() - s - 50000 }
    // Real published events of this run, sent again word for word, ten times each.
    const rows = sql(`select routing_key||'~'||payload from outbox_events where created_at>='${t0}' and published_at is not null and routing_key like 'dispatch.%' order by random() limit 8`).split('\n').filter(Boolean)
    await Promise.all(rows.flatMap((r) => { const i = r.indexOf('~'), key = r.slice(0, i), payload = r.slice(i + 1); seen.add(payload); return Array.from({ length: 10 }, async () => { try { const x = await fetch(`http://127.0.0.1:15673/api/exchanges/%2F/${'tomato.events'}/publish`, { method: 'POST', headers: h, body: JSON.stringify({ properties: { delivery_mode: 2, content_type: 'application/json' }, routing_key: key, payload, payload_encoding: 'string' }), signal: AbortSignal.timeout(4000) }); if (x.ok) { faults.duplicates++; if ((await x.json()).routed) faults.routed++ } } catch { /* broker is down */ } }) })); await sleep(1000)
  } faults.orders = seen.size
}
await end; await sleep(1500)
const W = `created_at >= '${t0}'`, Q = {
  orders_by_status: `select status, dispatch_status, count(*) from orders where ${W} group by 1,2`,
  assignments_total_and_distinct_orders: `select count(*), count(distinct a.order_id) from rider_assignments a join orders o on o.id=a.order_id where o.${W}`,
  orders_with_more_than_one_assignment_ever: `select count(*) from (select a.order_id from rider_assignments a join orders o on o.id=a.order_id where o.${W} group by 1 having count(*)>1) x`,
  orders_with_more_than_one_accepted_offer: `select count(*) from (select f.order_id from rider_offers f join orders o on o.id=f.order_id where f.status='ACCEPTED' and o.${W} group by 1 having count(*)>1) x`,
  offers_accepted_after_expiry: `select count(*) from rider_offers f join orders o on o.id=f.order_id where o.${W} and f.accepted_at > f.expires_at`,
  same_order_offered_twice_to_one_rider: `select count(*) from (select order_id, rider_id from rider_offers f join orders o on o.id=f.order_id where o.${W} group by 1,2 having count(*)>1) x`,
  offers_by_status: `select f.status, count(*) from rider_offers f join orders o on o.id=f.order_id where o.${W} group by 1 order by 1`,
  peak_simultaneous_orders_per_rider: PEAK(W),
  riders_with_load_left_or_over_capacity: `select count(*) filter (where active_load<>0), count(*) filter (where active_load>capacity), count(*) from riders where ${W}`,
  all_time_orders_with_two_active_assignments: `select count(*) from (select order_id from rider_assignments group by 1 having count(*) filter (where status='ACTIVE')>1) x`,
  unpublished_outbox_events: `select count(*) from outbox_events where published_at is null and available_at < now()`,
}
function PEAK(w) { return `with e as (select a.rider_id, a.assigned_at at, 1 d from rider_assignments a join orders o on o.id=a.order_id where o.${w} union all select a.rider_id, a.completed_at, -1 from rider_assignments a join orders o on o.id=a.order_id where o.${w} and a.completed_at is not null), s as (select sum(d) over (partition by rider_id order by at, d desc rows unbounded preceding) n from e) select max(n) from s` }
let db = ''; for (const [k, v] of Object.entries(Q)) { let r; try { r = sql(v) } catch (e) { r = 'QUERY FAILED ' + String(e.stderr).slice(0, 200) } db += `-- ${k}\n${v}\n=> ${r.replace(/\n/g, ' ; ')}\n\n` }
const text = `Scenario: 100 riders (capacity 2), 300 orders, 120 s${mode ? ', with injected faults ' + JSON.stringify(faults) : ''}\nStarted (UTC): ${t0}; riders online before the start: ${online}; simulator exit code: ${code}\n\n${out}\n\nDATABASE\n\n${db}`
writeFileSync(OUT + name + '.txt', text); console.log(text.slice(text.indexOf('Scenario'), 400), '\n...', out.slice(out.indexOf('{\n')), db); process.exit(0)
