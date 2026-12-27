const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const moneyShort = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 })
const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const dateTime = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export const formatMoney = (n: number) => money.format(n)
export const formatMoneyShort = (n: number) => moneyShort.format(n)
export const formatTime = (iso: string) => time.format(new Date(iso))
const timeSeconds = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
export const formatTimeSeconds = (iso: string) => timeSeconds.format(new Date(iso))
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso))
export const shortId = (id: string) => `#${id.slice(0, 8)}`
export const formatDistance = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`)
export const formatMs = (ms: number) => (ms < 1000 ? `${Math.round(ms)} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${(ms / 60_000).toFixed(1)} min`)

export function formatAgo(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000))
  if (s < 5) return 'just now'
  if (s < 60) return `${s} s ago`
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  return formatDateTime(iso)
}

/** Midnight some days ago, for date filters. 0 is today. */
export function startOfDay(daysAgo: number) {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - daysAgo)
  return d.toISOString()
}

/** Midnight in the user's time zone; "today" on every dashboard starts here. */
export const startOfToday = () => startOfDay(0)

export const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
