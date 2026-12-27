#!/usr/bin/env node
// Load simulator: moving riders, real orders, signed payments, slow and rejected offers.
// Needs Node 18+ and nothing else. Talks to the public API only, and checks the guarantees independently.
//
//   node simulator/simulate.mjs --riders 100 --orders 300 --duration 120
//
// Options (or environment variables): --url BASE_URL, --secret PAYMENT_WEBHOOK_SECRET, and ADMIN_EMAIL/ADMIN_PASSWORD
// for server-side latency percentiles. Exits with code 1 when any guarantee is broken.
import { createHmac, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean)
  .map((a) => a.trim().split(/\s+/)));
const URL_BASE = args.url ?? process.env.BASE_URL ?? 'http://localhost:8080';
const SECRET = args.secret ?? process.env.PAYMENT_WEBHOOK_SECRET ?? 'whsec_aiopen_r2_test';
const RIDERS = Number(args.riders ?? 100);
const ORDERS = Number(args.orders ?? 300);
const DURATION = Number(args.duration ?? 120) * 1000;
const CAPACITY = Number(args.capacity ?? 2);
const DRAIN = Number(args.drain ?? 60) * 1000;
const CENTER = { lat: 23.0225, lng: 72.5714 };

// How riders behave when an offer arrives.
const REJECT = 0.08, IGNORE = 0.05, SLOW = 0.10; // the rest accept within two seconds
const PING_MS = 5000, POLL_MS = 500;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const between = (a, b) => a + Math.random() * (b - a);
const percentile = (xs, p) => xs.length ? xs.toSorted((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil(p * xs.length) - 1)] : null;

const requests = { total: 0, failed: 0, latencies: [] };
const unexpected = new Map();

async function api(method, path, token, body, headers = {}) {
  const started = performance.now();
  requests.total++;
  try {
    const res = await fetch(URL_BASE + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    requests.latencies.push(performance.now() - started);
    return { status: res.status, body: text ? JSON.parse(text) : null };
  } catch (e) {
    requests.failed++;
    return { status: 0, body: { error: e.name } };
  }
}

function note(where, res) {
  const key = `${where}: ${res.status} ${res.body?.error ?? ''}`;
  unexpected.set(key, (unexpected.get(key) ?? 0) + 1);
}

const orders = new Map(); // id -> { readyAt, offeredAt, assignedAt, acceptedBy: [], delivered }
const stats = { offers: 0, accepted: 0, rejected: 0, ignored: 0, lateAttempts: 0, lateAccepted: 0, conflicts: {} };
const violations = [];
let running = true;

// ---- orders

async function placeOrder(actors, i) {
  const customer = actors.customers[i % actors.customers.length];
  const restaurant = actors.restaurants[i % actors.restaurants.length];
  const key = randomUUID();
  const body = {
    restaurant_id: restaurant.id, delivery_lat: CENTER.lat + between(-0.03, 0.03), delivery_lng: CENTER.lng + between(-0.03, 0.03),
    items: [{ name: 'Thali', quantity: 1 + (i % 3), unit_price: 150 }],
  };
  const create = () => api('POST', '/api/orders', customer.token, body, { 'Idempotency-Key': key });
  // Every tenth client double-submits, as a phone on a bad connection would.
  const [created, retry] = await Promise.all(i % 10 === 0 ? [create(), create()] : [create()]);
  if (![200, 201].includes(created.status)) return note('create order', created);
  if (retry && retry.body?.id !== created.body.id) violations.push(`duplicate order for one Idempotency-Key: ${key}`);
  const id = created.body.id;
  orders.set(id, { acceptedBy: [] });

  const event = JSON.stringify({ id: `sim-${id}`, type: 'payment.succeeded', data: { order_id: id, amount: created.body.total } });
  const t = Math.floor(Date.now() / 1000);
  const signature = `t=${t},v1=${createHmac('sha256', SECRET).update(`${t}.${event}`).digest('hex')}`;
  const paid = await api('POST', '/api/payments/webhook', null, event, { 'X-Signature': signature });
  if (paid.status !== 200) return note('payment webhook', paid);

  const ready = await api('POST', `/api/orders/${id}/status`, restaurant.token, { status: 'READY' });
  if (ready.status !== 200) return note('mark ready', ready);
  orders.get(id).readyAt ??= Date.now();
}

// ---- riders

class Rider {
  constructor(actor) {
    Object.assign(this, actor);
    this.lat = CENTER.lat + between(-0.015, 0.015);
    this.lng = CENTER.lng + between(-0.015, 0.015);
    this.heading = between(0, 360);
    this.carrying = 0;
    this.seen = new Set();
    this.jobs = [];
  }

  async move() {
    await sleep(between(0, PING_MS));
    while (running) {
      // About 25 km/h, turning back towards the centre when straying too far.
      this.heading = (this.heading + between(-40, 40) + 360) % 360;
      if (Math.hypot(this.lat - CENTER.lat, this.lng - CENTER.lng) > 0.02) {
        this.heading = (Math.atan2(CENTER.lng - this.lng, CENTER.lat - this.lat) * 180 / Math.PI + 360) % 360;
      }
      this.lat += 0.00031 * Math.cos(this.heading * Math.PI / 180);
      this.lng += 0.00034 * Math.sin(this.heading * Math.PI / 180);
      const res = await api('POST', `/api/riders/${this.id}/location`, this.token,
        { lat: this.lat, lng: this.lng, heading: this.heading, speed: 25 });
      if (res.status !== 200) note('location ping', res);
      await sleep(PING_MS);
    }
  }

  async poll() {
    await sleep(between(0, POLL_MS));
    while (running) {
      const res = await api('GET', `/api/riders/${this.id}/offers`, this.token);
      if (res.status !== 200) note('poll offers', res);
      for (const offer of res.body?.offers ?? []) {
        if (this.seen.has(offer.offer_id)) continue;
        this.seen.add(offer.offer_id);
        stats.offers++;
        const order = orders.get(offer.order_id);
        if (order) order.offeredAt ??= Date.now();
        this.jobs.push(this.respond(offer));
      }
      await sleep(POLL_MS);
    }
  }

  async respond({ offer_id, order_id }) {
    const path = `/api/riders/${this.id}/offers/${offer_id}`;
    const mood = Math.random();
    if (mood < REJECT) {
      await sleep(between(200, 2000));
      stats.rejected++;
      return api('POST', `${path}/reject`, this.token);
    }
    if (mood < REJECT + IGNORE) { // looks at the phone too late
      stats.ignored++;
      await sleep(30_500);
      stats.lateAttempts++;
      const late = await api('POST', `${path}/accept`, this.token);
      if (late.status === 200) {
        stats.lateAccepted++;
        violations.push(`offer ${offer_id} was accepted after it expired`);
      } else if (late.status !== 409) {
        note('late accept', late);
      }
      return;
    }
    await sleep(mood < REJECT + IGNORE + SLOW ? between(5000, 12_000) : between(200, 2000));

    // One in five riders double-taps the button.
    const tap = () => api('POST', `${path}/accept`, this.token);
    const taps = await Promise.all(Math.random() < 0.2 ? [tap(), tap()] : [tap()]);
    const wins = taps.filter((r) => r.status === 200).length;
    for (const r of taps.filter((r) => r.status !== 200)) {
      if (r.status === 409) stats.conflicts[r.body.error] = (stats.conflicts[r.body.error] ?? 0) + 1;
      else note('accept', r);
    }
    if (wins === 0) return;
    if (wins > 1) violations.push(`offer ${offer_id} was accepted ${wins} times`);
    stats.accepted++;
    this.carrying++;
    if (this.carrying > this.capacity) violations.push(`rider ${this.id} carries ${this.carrying} of ${this.capacity}`);
    const order = orders.get(order_id);
    order.acceptedBy.push(this.id);
    order.assignedAt = Date.now();
    if (order.acceptedBy.length > 1) violations.push(`order ${order_id} was assigned to ${order.acceptedBy.length} riders`);

    // Delivery is compressed: about 10 to 20 seconds instead of 20 minutes.
    await sleep(between(4000, 8000));
    const picked = await api('POST', `/api/orders/${order_id}/status`, this.token, { status: 'PICKED_UP' });
    if (picked.status !== 200) note('pick up', picked);
    await sleep(between(6000, 12_000));
    this.carrying--; // before the request: the server frees the slot before we see its answer
    const done = await api('POST', `/api/orders/${order_id}/status`, this.token, { status: 'DELIVERED' });
    if (done.status === 200) order.delivered = true;
    else note('deliver', done);
  }
}

// ---- run

const created = await api('POST', '/api/eval/actors', null,
  { riders: RIDERS, restaurants: 10, customers: 100, near: CENTER, rider_capacity: CAPACITY });
if (created.status !== 200) {
  console.error(`Cannot create actors (${created.status} ${created.body?.error}). Is ${URL_BASE} up with EVAL_ENABLED=true?`);
  process.exit(2);
}
console.log(`${RIDERS} riders (capacity ${CAPACITY}), ${ORDERS} orders over ${DURATION / 1000} s against ${URL_BASE}`);
const startedAt = Date.now();
const riders = created.body.riders.map((r) => new Rider(r));
const loops = riders.flatMap((r) => [r.move(), r.poll()]);
const ticker = setInterval(() => {
  const all = [...orders.values()];
  console.log(`${String(Math.round((Date.now() - startedAt) / 1000)).padStart(4)} s  orders ${all.length}  assigned `
    + `${all.filter((o) => o.assignedAt).length}  delivered ${all.filter((o) => o.delivered).length}  violations ${violations.length}`);
}, 10_000);

// Orders arrive evenly over the run, with some randomness.
const arrivals = Array.from({ length: ORDERS }, () => Math.random() * DURATION * 0.95);
await Promise.all(arrivals.map(async (at, i) => { await sleep(at); await placeOrder(created.body, i); }));
await sleep(Math.max(0, startedAt + DURATION - Date.now()));
const all = [...orders.values()];
const assignedInWindow = all.filter((o) => o.assignedAt).length;
const deadline = Date.now() + DRAIN; // let the last orders finish, including those waiting out ignored offers
while (Date.now() < deadline && all.some((o) => !o.delivered)) await sleep(500);
running = false;
clearInterval(ticker);
await Promise.all(loops);
await Promise.all(riders.flatMap((r) => r.jobs));

// ---- report

const summary = (xs) => ({ samples: xs.length, avg: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null, p50: percentile(xs, 0.5), p95: percentile(xs, 0.95), p99: percentile(xs, 0.99), max: xs.length ? Math.max(...xs) : null });
const rounded = (s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v === null ? null : Math.round(v)]));
const report = {
  config: { riders: RIDERS, orders: ORDERS, duration_s: DURATION / 1000, capacity: CAPACITY },
  orders: {
    created: all.length, assigned_within_window: assignedInWindow, assigned: all.filter((o) => o.assignedAt).length,
    delivered: all.filter((o) => o.delivered).length, without_assignment: all.filter((o) => !o.assignedAt).length,
  },
  offers: stats,
  ready_to_offer_seen_ms: rounded(summary(all.filter((o) => o.offeredAt && o.readyAt).map((o) => Math.max(0, o.offeredAt - o.readyAt)))),
  ready_to_assigned_ms: rounded(summary(all.filter((o) => o.assignedAt && o.readyAt).map((o) => o.assignedAt - o.readyAt))),
  http: { requests: requests.total, transport_failures: requests.failed, latency_ms: rounded(summary(requests.latencies)) },
  unexpected_responses: Object.fromEntries(unexpected),
  violations,
};

if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
  const login = await api('POST', '/api/auth/login', null, { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
  if (login.status === 200) {
    const minutes = Math.ceil((Date.now() - startedAt) / 60_000);
    report.server = {
      metrics: (await api('GET', `/api/admin/dispatch/metrics?windowMinutes=${minutes}`, login.body.token)).body,
      invariants: (await api('GET', '/api/admin/dispatch/invariants', login.body.token)).body,
      queues: (await api('GET', '/api/admin/dispatch/queues', login.body.token)).body,
    };
    for (const [name, value] of Object.entries(report.server.invariants)) {
      if (value !== 0) violations.push(`database check ${name} = ${value}`);
    }
  } else {
    note('admin login', login);
  }
}

mkdirSync(new URL('./results/', import.meta.url), { recursive: true });
const file = new URL(`./results/${new Date().toISOString().replaceAll(':', '-').slice(0, 19)}.json`, import.meta.url);
writeFileSync(file, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
const ok = violations.length === 0 && report.orders.without_assignment === 0 && report.orders.created === ORDERS;
console.log(ok ? '\nPASS: every order assigned, no double assignment, no capacity violation' : '\nFAIL');
process.exit(ok ? 0 : 1);
