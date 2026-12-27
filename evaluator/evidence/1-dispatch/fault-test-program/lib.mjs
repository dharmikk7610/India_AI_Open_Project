import { createHmac, randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
export const ROOT = 'C:/coding/Freelancing/AI_inovation'
export const env = Object.fromEntries(readFileSync(ROOT + '/.env', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]))
export const BASE = process.env.QA_BASE ?? 'http://localhost:8088'
const DOCKER = 'C:/Program Files/Docker/Docker/resources/bin/docker.exe'
export const docker = (...a) => execFileSync(DOCKER, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
export const sql = (q) => docker('exec', 'tomato-postgres-1', 'psql', '-U', env.DATABASE_USERNAME, '-d', 'tomato', '-Atc', q).trim()
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const uuid = randomUUID
export async function api(method, path, { token, body, headers, raw, timeout = 20000 } = {}) {
  const t = performance.now()
  const res = await fetch(BASE + path, { method, signal: AbortSignal.timeout(timeout), headers: { ...(body !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token && { Authorization: `Bearer ${token}` }), ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) })
  const text = await res.text(); let json = null; try { json = JSON.parse(text) } catch {}
  return { status: res.status, json, text, ms: performance.now() - t, headers: res.headers, code: json?.error }
}
export const results = []
export async function t(id, module, name, fn) {
  const start = Date.now()
  try { const note = await fn(); results.push({ id, module, name, status: 'PASS', note: typeof note === 'string' ? note : '', ms: Date.now() - start }) }
  catch (e) { results.push({ id, module, name, status: e.blocked ? 'BLOCKED' : 'FAIL', note: String(e.message).slice(0, 400), ms: Date.now() - start }) }
}
export const ok = (c, m) => { if (!c) throw new Error(m) }
export const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`) }
export const want = (r, status, code) => { if (r.status !== status || (code && r.code !== code)) throw new Error(`expected ${status} ${code ?? ''}, got ${r.status} ${r.code ?? ''} ${r.text.slice(0, 160)}`); return r }
export const until = async (fn, ms, what) => { const end = Date.now() + ms; let last; while (Date.now() < end) { last = await fn(); if (last) return last; await sleep(250) } throw new Error(`timed out after ${ms} ms: ${what}`) }
let spot = 0; const seed = Math.random() * 4
/** Every scenario gets its own area, so riders of other tests cannot interfere. */
export const area = () => ({ lat: -48 + (spot % 7) * 5 + seed, lng: -170 + spot++ * 6 + seed })
export async function actors(riders, restaurants, customers, near, cap = 2) { return want(await api('POST', '/api/eval/actors', { body: { riders, restaurants, customers, near, rider_capacity: cap } }), 200).json }
export const sign = (raw, ts = Math.floor(Date.now() / 1000), secret = env.PAYMENT_WEBHOOK_SECRET) => `t=${ts},v1=${createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex')}`
export const event = (order_id, amount, type = 'payment.succeeded', id = 'qa-' + uuid()) => ({ id, type, data: { order_id, amount } })
export const webhook = (ev, sig) => { const raw = JSON.stringify(ev); return api('POST', '/api/payments/webhook', { raw, headers: { 'X-Signature': sig ?? sign(raw) } }) }
export const orderBody = (rest, near, extra = {}) => ({ restaurant_id: rest.id, delivery_lat: near.lat + 0.01, delivery_lng: near.lng + 0.01, delivery_address: 'QA street 1', items: [{ name: 'Thali', quantity: 2, unit_price: 225 }], ...extra })
export const place = async (c, rest, near, extra) => want(await api('POST', '/api/orders', { token: c.token, body: orderBody(rest, near, extra), headers: { 'Idempotency-Key': uuid() } }), 201).json
export const status = (who, id, s) => api('POST', `/api/orders/${id}/status`, { token: who.token, body: { status: s } })
export const get = async (who, id) => want(await api('GET', `/api/orders/${id}`, { token: who.token }), 200).json
export const paid = async (c, r, near) => { const o = await place(c, r, near); want(await webhook(event(o.id, o.total)), 200); return o }
export const ready = async (c, r, near) => { const o = await paid(c, r, near); want(await status(r, o.id, 'READY'), 200); return o }
export const ping = (r, lat, lng) => api('POST', `/api/riders/${r.id}/location`, { token: r.token, body: { lat, lng } })
export const offers = async (r) => want(await api('GET', `/api/riders/${r.id}/offers`, { token: r.token }), 200).json.offers
export const accept = (r, o) => api('POST', `/api/riders/${r.id}/offers/${o.offer_id ?? o}/accept`, { token: r.token })
export const offerFor = (r, orderId, ms = 6000) => until(async () => (await offers(r)).find((o) => o.order_id === orderId), ms, 'offer for the order')
/** Keeps riders at fixed places with the documented 5 s ping. */
export function keepAlive(list) { const go = () => list.forEach(([r, p]) => !r.silent && ping(r, p.lat, p.lng).catch(() => {})); const i = setInterval(go, 5000); return () => clearInterval(i) }
export const north = (p, m) => ({ lat: p.lat + m / 111320, lng: p.lng })
export async function admin() { return want(await api('POST', '/api/auth/login', { body: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD } }), 200).json }
export async function restaurantAt(rest, near) { want(await api('PUT', `/api/restaurants/${rest.id}`, { token: rest.token, body: { name: 'QA kitchen', description: '', cuisine: 'QA', address: 'QA road', image_url: null, lat: near.lat, lng: near.lng, avg_prep_minutes: 15, open: true } }), 200) }
export function sse(who, id, headers = {}) {
  const ctl = new AbortController(); const events = []; const s = { events, closed: false, status: 0, stop: () => ctl.abort() }
  s.ready = fetch(`${BASE}/api/orders/${id}/track`, { headers: { Authorization: `Bearer ${who.token}`, Accept: 'text/event-stream', ...headers }, signal: ctl.signal }).then(async (res) => {
    s.status = res.status
    s.done = (async () => { let buf = ''; const dec = new TextDecoder(); try { for await (const c of res.body) { buf += dec.decode(c, { stream: true }); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const block = buf.slice(0, i); buf = buf.slice(i + 2); const e = {}; for (const l of block.split('\n')) { const k = l.indexOf(':'); e[l.slice(0, k)] = l.slice(k + 1).trim() } if (e.event) events.push({ event: e.event, id: e.id, data: JSON.parse(e.data), at: Date.now() }) } } } catch {} s.closed = true })()
    return res.status
  })
  return s
}
export function report(file) {
  results.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })); writeFileSync(file, JSON.stringify(results, null, 1))
  for (const r of results) console.log(`${r.status.padEnd(7)} ${r.id.padEnd(8)} ${r.name}${r.note ? '  -> ' + r.note : ''}`)
  const n = (s) => results.filter((r) => r.status === s).length; console.log(`TOTAL ${results.length} pass ${n('PASS')} fail ${n('FAIL')} blocked ${n('BLOCKED')}`)
}
