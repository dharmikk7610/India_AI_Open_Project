#!/usr/bin/env node
// Plays the payment provider for one order: forged, changed, old, wrong amount, valid, repeated.
//   node evaluator/demo/payment.mjs <order id> <order total>
// Reads the webhook secret from .env and never prints it. Test events only; no money moves.
import { createHmac, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'

const [orderId, total] = process.argv.slice(2)
if (!/^[0-9a-f-]{36}$/.test(orderId ?? '') || !(Number(total) > 0)) {
  console.error('Usage: node evaluator/demo/payment.mjs <order id> <order total>')
  process.exit(2)
}
const env = Object.fromEntries(readFileSync(new URL('../../.env', import.meta.url), 'utf8').split(/\r?\n/)
  .filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]))
const url = `http://localhost:${env.APP_PORT || 8080}/api/payments/webhook`
const now = Math.floor(Date.now() / 1000)
const body = (amount) => JSON.stringify({ id: `demo-${randomUUID()}`, type: 'payment.succeeded', data: { order_id: orderId, amount } })
const sign = (raw, t = now, secret = env.PAYMENT_WEBHOOK_SECRET) =>
  `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`

async function send(title, raw, signature, expected) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': signature }, body: raw })
  const answer = await res.json()
  console.log(`${res.status === expected ? 'as expected' : 'UNEXPECTED '}  ${title.padEnd(34)} ${res.status} ${answer.error ?? answer.status}`)
  if (res.status !== expected) process.exitCode = 1
}

const good = body(Number(total))
await send('1. signed with a wrong secret', good, sign(good, now, 'not-the-secret'), 401)
await send('2. body changed after signing', good.replace('"amount":', '"amount": '), sign(good), 401)
await send('3. signature 10 minutes old', good, sign(good, now - 600), 401)
const wrong = body(Number(total) + 1)
await send('4. valid signature, wrong amount', wrong, sign(wrong), 422)
await send('5. valid event', good, sign(good), 200)
await send('6. the same event again', good, sign(good), 200)
