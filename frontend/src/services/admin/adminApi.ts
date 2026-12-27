import { get, post } from '@/services/api/client'
import type { AdminRestaurant, Analytics, Delay, DispatchMetrics, Invariants, OrderDispatch, Overview, Rider, RiderPerformance } from '@/types/api'

export const adminApi = {
  overview: (since: string, signal?: AbortSignal) => get<Overview>('/admin/overview', { since }, signal),
  analytics: (since: string, tz: string, signal?: AbortSignal) => get<Analytics>('/admin/analytics', { since, tz }, signal),
  riders: (since: string, signal?: AbortSignal) => get<Rider[]>('/admin/riders', { since }, signal),
  restaurants: (since: string) => get<AdminRestaurant[]>('/admin/restaurants', { since }),
  orderDispatch: (id: string, signal?: AbortSignal) => get<OrderDispatch>(`/admin/orders/${id}/dispatch`, undefined, signal),
  delay: (id: string) => get<Delay>(`/admin/orders/${id}/delay`),
  redispatch: (id: string) => post<void>(`/admin/orders/${id}/redispatch`),
  metrics: (windowMinutes: number, signal?: AbortSignal) => get<DispatchMetrics>('/admin/dispatch/metrics', { windowMinutes }, signal),
  riderPerformance: () => get<RiderPerformance[]>('/admin/riders/performance'),
  invariants: () => get<Invariants>('/admin/dispatch/invariants'),
  queues: () => get<Record<string, number | null>>('/admin/dispatch/queues'),
}
