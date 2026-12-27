import type { Order, OrderDispatch } from '@/types/api'
import { formatDistance } from './format'

export type EventState = 'success' | 'pending' | 'expired' | 'failed'

export interface DispatchEvent {
  key: string
  at: string
  title: string
  detail?: string
  state: EventState
  /** Set while an offer is waiting for its answer. */
  expiresAt?: string
}

type TimelineOrder = Pick<Order, 'id' | 'status' | 'dispatch_status' | 'history'>

/** Rebuilds what happened to an order from the backend's own records, oldest first. Nothing in it is assumed. */
export function dispatchTimeline(order: TimelineOrder, { offers, attempts }: Pick<OrderDispatch, 'offers' | 'attempts'>): DispatchEvent[] {
  const events: DispatchEvent[] = []
  const reached = (status: Order['status']) => order.history.find((h) => h.to === status)

  const ready = reached('READY')
  if (ready) events.push({ key: 'ready', at: ready.at, title: 'Order marked ready', state: 'success' })
  if (attempts.length) events.push({ key: 'received', at: attempts[0].created_at, title: 'Dispatch event received', detail: 'The dispatcher started searching', state: 'success' })

  // A long wait repeats the same fruitless search; one line with a count says the same.
  for (let i = 0; i < attempts.length; i++) {
    const a = attempts[i]
    const range = `within ${formatDistance(a.radius_meters)}`
    if (a.outcome === 'OFFERED') {
      events.push({ key: `search-${i}`, at: a.created_at, title: `${a.candidates} nearby ${a.candidates === 1 ? 'rider' : 'riders'} found`, detail: range, state: 'success' })
    } else if (a.outcome === 'EXHAUSTED') {
      events.push({ key: `search-${i}`, at: a.created_at, title: 'Search given up', detail: 'Needs a manual restart', state: 'failed' })
    } else {
      const first = i
      while (attempts[i + 1]?.outcome === 'NO_RIDER') i++
      const times = i - first + 1
      events.push({
        key: `search-${first}`, at: attempts[i].created_at, title: 'No free rider found',
        detail: `${times > 1 ? `${times} searches, last ` : ''}within ${formatDistance(attempts[i].radius_meters)}`, state: 'pending',
      })
    }
  }

  for (const o of offers) {
    const distance = o.distance_meters === null ? undefined : `${formatDistance(o.distance_meters)} from the restaurant`
    events.push({
      key: `offer-${o.id}`, at: o.created_at, title: `Offered to ${o.rider_name}`, detail: distance,
      state: o.status === 'PENDING' ? 'pending' : 'success', expiresAt: o.status === 'PENDING' ? o.expires_at : undefined,
    })
    const answer = { key: `answer-${o.id}`, at: o.responded_at ?? o.expires_at }
    if (o.status === 'ACCEPTED') {
      events.push({ ...answer, title: `${o.rider_name} accepted`, state: 'success' })
      events.push({ key: `assigned-${o.id}`, at: answer.at, title: 'Assignment confirmed', state: 'success' })
    }
    if (o.status === 'REJECTED') events.push({ ...answer, title: `${o.rider_name} rejected`, state: 'failed' })
    if (o.status === 'EXPIRED') events.push({ ...answer, at: o.expires_at, title: `Offer to ${o.rider_name} expired`, detail: 'No answer within 30 seconds', state: 'expired' })
    if (o.status === 'CANCELLED') events.push({ ...answer, title: `Offer to ${o.rider_name} withdrawn`, state: 'expired' })
  }

  const pickedUp = reached('PICKED_UP')
  if (pickedUp) events.push({ key: 'picked-up', at: pickedUp.at, title: 'Delivery started', state: 'success' })
  const delivered = reached('DELIVERED')
  if (delivered) events.push({ key: 'delivered', at: delivered.at, title: 'Delivery completed', state: 'success' })
  const cancelled = reached('CANCELLED')
  if (cancelled) events.push({ key: 'cancelled', at: cancelled.at, title: 'Order cancelled', detail: cancelled.reason ?? undefined, state: 'failed' })

  // Stable sort: events of the same instant stay in the order above. Compared as times, because fractions vary in length.
  return events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}
