import { expect, test } from 'vitest'
import type { OrderDispatch } from '@/types/api'
import { dispatchTimeline } from './dispatchTimeline'

const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 10, 0, s)).toISOString()
const history = (...steps: ['READY' | 'PICKED_UP' | 'DELIVERED' | 'CANCELLED', number][]) =>
  steps.map(([to, s]) => ({ from: null, to, actor_role: 'SYSTEM', reason: null, at: at(s) }))
const offer = (id: string, status: OrderDispatch['offers'][number]['status'], from: number, answered: number | null) => ({
  id, rider_id: id, rider_name: id, status, distance_meters: 500, created_at: at(from), expires_at: at(from + 30), responded_at: answered === null ? null : at(answered),
})
const search = (outcome: 'OFFERED' | 'NO_RIDER' | 'EXHAUSTED', s: number) => ({ outcome, radius_meters: 3000, candidates: 2, created_at: at(s) })

test('an expired offer followed by an accepted one', () => {
  const events = dispatchTimeline(
    { id: 'o', status: 'DELIVERED', dispatch_status: 'ASSIGNED', history: history(['READY', 0], ['PICKED_UP', 50], ['DELIVERED', 59]) },
    { attempts: [search('OFFERED', 1), search('OFFERED', 32)], offers: [offer('Ravi', 'EXPIRED', 1, null), offer('Asha', 'ACCEPTED', 32, 40)] },
  )
  expect(events.map((e) => [e.title, e.state])).toEqual([
    ['Order marked ready', 'success'], ['Dispatch event received', 'success'], ['2 nearby riders found', 'success'], ['Offered to Ravi', 'success'],
    ['Offer to Ravi expired', 'expired'], ['2 nearby riders found', 'success'], ['Offered to Asha', 'success'], ['Asha accepted', 'success'],
    ['Assignment confirmed', 'success'], ['Delivery started', 'success'], ['Delivery completed', 'success'],
  ])
})

test('repeated empty searches become one line, and giving up is a failure', () => {
  const events = dispatchTimeline(
    { id: 'o', status: 'READY', dispatch_status: 'FAILED', history: history(['READY', 0]) },
    { offers: [], attempts: [search('NO_RIDER', 1), search('NO_RIDER', 2), search('NO_RIDER', 4), search('EXHAUSTED', 8)] },
  )
  expect(events.slice(2).map((e) => [e.title, e.detail, e.state])).toEqual([
    ['No free rider found', '3 searches, last within 3.0 km', 'pending'], ['Search given up', 'Needs a manual restart', 'failed'],
  ])
})

test('only an open offer carries a deadline, and an order that is not ready has no events', () => {
  const events = dispatchTimeline({ id: 'o', status: 'READY', dispatch_status: 'SEARCHING', history: history(['READY', 0]) },
    { attempts: [search('OFFERED', 1)], offers: [offer('Ravi', 'PENDING', 1, null)] })
  expect(events.filter((e) => e.expiresAt).map((e) => e.title)).toEqual(['Offered to Ravi'])
  expect(dispatchTimeline({ id: 'o', status: 'ACCEPTED', dispatch_status: 'NONE', history: [] }, { attempts: [], offers: [] })).toEqual([])
})
