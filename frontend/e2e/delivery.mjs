// Plays one full delivery through the real UI and backend, with four roles in four tabs.
// Needs the dev server in demo mode, a backend with EVAL_ENABLED and PAYMENT_SANDBOX, Chrome, and ADMIN_EMAIL / ADMIN_PASSWORD.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const BASE = process.env.E2E_URL ?? 'http://localhost:5180'
const OUT = process.env.E2E_SCREENSHOTS ?? 'e2e/screenshots'
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD, for example from ../.env')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const problems = []
const results = []
let step = ''
let orderId = ''
const CRITICAL = /role logins|fill cart|place order|marks ready|accepts the offer|^pickup/
async function check(name, fn) {
  step = name
  const t = Date.now()
  try { await fn(); results.push(`ok   ${name} (${Date.now() - t} ms)`) } catch (e) { results.push(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 6).join(' | ')}`); if (CRITICAL.test(name)) { for (const [w, p] of Object.entries({ c, r, d, a })) await p.screenshot({ path: `${OUT}/fail-${w}.png` }).catch(() => {}); await finish() } }
}
const desktop = { width: 1440, height: 900 }
const mobile = { width: 390, height: 844 }
const ctx = await browser.newContext({ viewport: desktop }) // shared localStorage, one session per tab
if (!(await (await ctx.request.get(BASE)).text()).includes('tomato.svg')) { console.log('ABORT: not the Tomato app at ' + BASE); process.exit(1) }
function watch(page, who) {
  page.setDefaultTimeout(12_000)
  page.on('pageerror', (e) => problems.push(`${who} [${step}] pageerror ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${who} [${step}] console ${m.text().slice(0, 300)} ${m.location().url}`) })
  return page
}
const tab = async (who) => watch(await ctx.newPage(), who)
const shot = async (page, name) => { await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/${name}.png` }) }
const overflow = async (page, name) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  if (w > 0) problems.push(`${name}: page is ${w}px wider than the screen`)
}

const c = await tab('customer'); const r = await tab('restaurant'); const d = await tab('rider'); const a = await tab('admin')
await check('login page and demo accounts', async () => {
  await c.goto(`${BASE}/`)
  await c.waitForURL('**/login')
  await c.getByRole('button', { name: 'Create demo accounts' }).click()
  await c.getByRole('button', { name: /Demo Customer/ }).waitFor()
  await shot(c, '01-login')
})
await check('form validation and wrong password', async () => {
  await a.goto(`${BASE}/login`)
  await a.getByRole('button', { name: 'Log in' }).click()
  await a.getByText('Enter a valid email address').waitFor()
  await a.getByLabel('Email').fill('nobody@example.com'); await a.getByLabel('Password').fill('wrong-password')
  await a.getByRole('button', { name: 'Log in' }).click()
  await a.locator('form [role=alert]').waitFor()
})
await check('admin password login', async () => {
  await a.getByLabel('Email').fill(ADMIN_EMAIL); await a.getByLabel('Password').fill(ADMIN_PASSWORD)
  await a.getByRole('button', { name: 'Log in' }).click()
  await a.waitForURL('**/admin/dashboard'); await a.getByText('Awaiting dispatch').waitFor()
})
await check('role logins', async () => {
  await r.goto(`${BASE}/login`); await r.getByRole('button', { name: /Sabarmati/ }).click(); await r.waitForURL('**/restaurant/dashboard')
  await d.goto(`${BASE}/login`); await d.getByRole('button', { name: /Demo Rider/ }).click(); await d.waitForURL('**/rider/dashboard')
  await c.getByRole('button', { name: /Demo Customer/ }).click(); await c.waitForURL('**/customer/dashboard')
})
await check('rider goes on duty with simulated GPS', async () => {
  await d.getByRole('switch', { name: 'On duty' }).click()
  await d.getByText(/sent just now/).waitFor()
  await shot(d, '02-rider-dashboard')
})
await check('customer cannot open the admin area', async () => {
  await c.goto(`${BASE}/admin/dashboard`); await c.waitForURL('**/customer/dashboard')
})
await check('delivery location', async () => {
  await c.getByRole('button', { name: 'Set delivery location' }).last().click()
  await c.locator('.leaflet-container').waitFor(); await c.waitForTimeout(400)
  const box = await c.locator('.leaflet-container').boundingBox()
  await c.mouse.click(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40)
  await c.getByLabel('Address').fill('12 Riverside Apartments, Paldi')
  await shot(c, '03-location')
  await c.getByRole('button', { name: 'Deliver here' }).click()
  await c.getByText('Restaurants near you').waitFor()
  await c.getByText(/About \d+ min/).first().waitFor()
  await c.waitForTimeout(600); await shot(c, '04-customer-dashboard')
})
await check('search and open restaurant', async () => {
  await c.getByRole('searchbox').fill('khaman'); await c.keyboard.press('Enter')
  await c.waitForURL('**/restaurants?q=khaman')
  const id = await r.evaluate(() => JSON.parse(sessionStorage.getItem('tomato-session')).state.session.id)
  await c.locator(`a[href="/customer/restaurants/${id}"]`).waitFor()
  await shot(c, '05-search')
  await c.locator(`a[href="/customer/restaurants/${id}"]`).click()
})
await check('fill cart', async () => {
  await c.getByRole('button', { name: 'Add Gujarati Thali' }).click()
  await c.getByRole('complementary', { name: 'Your cart' }).getByRole('button', { name: 'One more Gujarati Thali' }).click()
  await c.getByRole('button', { name: 'Add Khaman' }).click()
  await shot(c, '06-restaurant')
  await c.getByRole('link', { name: 'Review cart' }).click()
  await c.getByText('₹600.00').first().waitFor()
  await shot(c, '07-cart')
  await c.getByRole('button', { name: 'Go to checkout' }).click()
})
await check('place order, failed payment, then success', async () => {
  await c.getByRole('button', { name: 'Place order and pay' }).click()
  await c.waitForURL('**/checkout?order=*'); orderId = new URL(c.url()).searchParams.get('order')
  await c.getByRole('button', { name: 'Simulate a failed payment' }).click()
  await c.getByText('The payment failed').waitFor()
  await shot(c, '08-payment-failed')
  await c.getByRole('button', { name: /simulated\)/ }).click()
  await c.getByText('Payment confirmed').waitFor()
  await c.getByRole('link', { name: 'Track your order' }).click()
  await c.getByText('Live', { exact: true }).waitFor()
})
await check('restaurant marks ready', async () => {
  await r.getByText('Demo Customer').first().waitFor()
  await shot(r, '09-restaurant-dashboard')
  await r.getByRole('button', { name: 'Mark ready' }).first().click()
})
await check('rider accepts the offer', async () => {
  await d.getByRole('link', { name: /waiting for your answer/ }).click()
  await d.getByRole('button', { name: 'Accept' }).waitFor()
  await shot(d, '10-offer')
  await d.getByRole('button', { name: 'Accept' }).click()
  await d.getByText('Delivery accepted').waitFor()
  await d.getByRole('link', { name: 'Deliveries' }).first().click()
  await d.getByRole('link', { name: 'Map and details' }).click()
})
await check('customer sees rider, position and ETA live', async () => {
  await c.getByText('Demo Rider', { exact: true }).waitFor()
  await c.getByText(/Updated/).waitFor()
  await c.getByText(/^\d+ min$/).waitFor()
  await shot(c, '11-tracking')
})
await check('admin dispatch map', async () => {
  await a.getByRole('navigation').getByRole('link', { name: /^Live dispatch/ }).first().click()
  await a.locator('.leaflet-marker-icon').first().waitFor()
  await a.waitForTimeout(1500); await shot(a, '12-dispatch')
  await a.locator(`aside button:has-text("${orderId.slice(0, 8)}")`).first().click()
  await a.getByText('Dispatch timeline', { exact: true }).waitFor(); await shot(a, '13-dispatch-order')
})
await check('pickup', async () => {
  await d.getByRole('button', { name: 'Confirm pickup' }).click()
  await d.getByRole('button', { name: 'Yes, picked up' }).click()
  await d.getByRole('button', { name: 'Mark delivered' }).waitFor()
  await c.getByText('On the way').first().waitFor()
})
await check('rider moves on the customer map without reload', async () => {
  const pos = () => c.locator('text=/^\\d+\\.\\d{5}, \\d+\\.\\d{5}/').first().textContent()
  const before = await pos()
  for (let i = 0; i < 24; i++) { await c.waitForTimeout(500); if ((await pos()).slice(0, 18) !== before.slice(0, 18)) return }
  throw new Error(`still at ${before}`)
})
await check('support chat', async () => {
  await c.getByRole('button', { name: 'Get help' }).click()
  await c.getByRole('button', { name: 'Where is my rider?' }).click()
  await c.getByText(/live order data/i).last().waitFor({ timeout: 20_000 })
  await c.waitForTimeout(700); await shot(c, '14-support'); await c.keyboard.press('Escape')
})
await check('delivered', async () => {
  await d.getByRole('button', { name: 'Mark delivered' }).click()
  await d.getByRole('button', { name: 'Yes, delivered' }).click()
  await c.getByText('Delivered. Enjoy!').waitFor()
  await c.getByText('Tracking finished').waitFor()
  await shot(c, '15-delivered')
  await c.getByRole('link', { name: 'Rate and see details' }).click()
  await c.getByRole('button', { name: '5 stars' }).click()
  await c.getByText('Your rating').waitFor(); await shot(c, '16-order-details')
})
await check('order history filters and dispatch progress', async () => {
  const row = (p) => p.getByRole('row').filter({ hasText: orderId.slice(0, 8) })
  await c.goto(`${BASE}/customer/orders`); await row(c).waitFor()
  await c.getByRole('combobox', { name: 'Order date' }).click()
  const filtered = c.waitForResponse((x) => x.url().includes('since=') && x.ok())
  await c.getByRole('option', { name: 'Today' }).click(); await filtered; await row(c).waitFor()
  await c.getByRole('button', { name: 'Cancelled', exact: true }).click(); await row(c).waitFor({ state: 'detached' })
  await r.goto(`${BASE}/restaurant/orders/${orderId}`); await r.getByLabel('Dispatch progress').first().waitFor()
})
await check('restaurant menu editing', async () => {
  await r.getByRole('link', { name: 'Menu' }).first().click()
  await r.getByRole('button', { name: 'Add dish' }).click()
  await r.getByRole('button', { name: 'Save dish' }).click()
  await r.getByText('Enter a name').waitFor()
  await r.getByLabel('Name').fill('Test Dhokla'); await r.getByLabel('Price').fill('75.5')
  await r.getByRole('button', { name: 'Save dish' }).click()
  await r.getByText('Test Dhokla').waitFor(); await shot(r, '17-menu')
  await r.getByRole('button', { name: 'Remove Test Dhokla' }).click()
  await r.getByRole('button', { name: 'Remove dish' }).click()
  await r.getByText('Test Dhokla removed').waitFor()
})
await check('every other page opens', async () => {
  const pages = [
    [r, 'restaurant/orders', 'New orders appear'], [r, `restaurant/orders/${orderId}`, 'Order placed'], [r, 'restaurant/profile', 'Taking orders'],
    [d, 'rider/deliveries', 'Completed'], [d, 'rider/profile', 'Delivery record'], [d, 'rider/offers', 'Offers'],
    [a, 'admin/dashboard', 'System health'], [a, 'admin/orders', 'Restaurant'], [a, `admin/orders?order=${orderId}`, 'Demo Rider'], [a, 'admin/riders', 'Demo Rider'],
    [a, 'admin/restaurants', 'Sabarmati'], [a, 'admin/analytics', 'Daily revenue'], [a, 'admin/support', 'No order selected'],
    [c, 'customer/orders', 'Sabarmati'], [c, 'customer/profile', '12 Riverside'], [c, 'customer/cart', 'Your cart is empty'], [c, 'nowhere', 'nothing at this address'],
  ]
  await Promise.all([c, r, d, a].map(async (who) => {
    for (const [p, path, text] of pages.filter((x) => x[0] === who)) {
      await p.goto(`${BASE}/${path}`)
      await p.getByText(text).first().waitFor({ state: 'attached' }).catch(() => { throw new Error(`${path}: "${text}" not shown`) })
      await p.waitForTimeout(700); await shot(p, `20-${path.replace(/[/?=]/g, '-').replace(orderId, 'id')}`)
    }
  }))
})
await check('mobile layouts', async () => {
  for (const p of [c, r, d, a]) await p.setViewportSize(mobile)
  const id = await r.evaluate(() => JSON.parse(sessionStorage.getItem('tomato-session')).state.session.id)
  const jobs = [[c, ['customer/dashboard', `customer/restaurants/${id}`, `customer/orders/${orderId}/track`, 'customer/orders']],
    [r, ['restaurant/dashboard', 'restaurant/menu']], [d, ['rider/dashboard', `rider/deliveries/${orderId}`]], [a, ['admin/dashboard', 'admin/dispatch', 'admin/orders', 'admin/analytics']]]
  await Promise.all(jobs.map(async ([p, paths]) => {
    for (const path of paths) {
      await p.goto(`${BASE}/${path}`); await p.waitForTimeout(1500)
      const name = `30-m-${path.replace(/\//g, '-').replace(orderId, 'id').replace(id, 'id')}`
      await overflow(p, name); await shot(p, name)
    }
  }))
  await r.getByRole('button', { name: 'Open menu' }).click(); await r.getByRole('link', { name: 'Profile' }).waitFor(); await shot(r, '31-m-menu')
})
await check('nothing clicked offline is sent later', async () => {
  await r.setViewportSize(desktop); await r.goto(`${BASE}/restaurant/menu`)
  const dish = r.getByRole('switch', { name: /is available/ }).first(); await dish.waitFor()
  const seen = problems.length; const writes = []
  const record = (q) => q.method() !== 'GET' && writes.push(q.url())
  await ctx.setOffline(true); await r.getByText('You are offline').waitFor()
  await dish.click(); await r.getByText('Cannot reach the server').first().waitFor()
  r.on('request', record)
  await ctx.setOffline(false); await r.getByText('You are offline').waitFor({ state: 'detached' }); await r.waitForTimeout(2000)
  r.off('request', record); problems.length = seen // failed requests are expected while offline
  if (writes.length) throw new Error(`sent after reconnecting: ${writes}`)
})
await check('leaving a page during a map zoom', async () => {
  for (let i = 0; i < 3; i++) {
    await r.getByRole('navigation').getByRole('link', { name: 'Profile' }).first().click()
    await r.locator('.leaflet-control-zoom-in').click(); await r.waitForTimeout(60)
    await r.getByRole('navigation').getByRole('link', { name: 'Menu' }).first().click(); await r.waitForTimeout(400)
  }
  if (problems.some((p) => p.includes('_leaflet_pos'))) throw new Error('the map threw after it was removed')
})
await check('rejected token leads to login with a reason', async () => {
  await c.evaluate(() => { const s = JSON.parse(sessionStorage.getItem('tomato-session')); s.state.session.token += 'x'; sessionStorage.setItem('tomato-session', JSON.stringify(s)) })
  await c.goto(`${BASE}/customer/orders`); await c.waitForURL('**/login'); await c.getByText('Your session has ended').waitFor()
})
await finish()
async function finish() {
  await browser.close()
  console.log(results.join('\n')); console.log('order', orderId); console.log('--- problems'); console.log([...new Set(problems)].slice(0, 40).join('\n') || 'none')
  process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0)
}
