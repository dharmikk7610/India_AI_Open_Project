import { useQueries } from '@tanstack/react-query'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { adminApi } from '@/services/admin/adminApi'
import { orderApi } from '@/services/orders/orderApi'
import type { Order, OrderDispatch, OrderListItem } from '@/types/api'
import { dispatchTimeline, type DispatchEvent } from '@/utils/dispatchTimeline'

export interface Activity {
  order: OrderListItem
  event: DispatchEvent
}

const ORDERS = 8

/**
 * The newest dispatch events of the most recently changed orders. An order is read again only when it changed or while
 * it is waiting for a rider, so a quiet system causes no requests here.
 */
export function useDispatchActivity(orders: OrderListItem[]): { activity: Activity[]; loading: boolean; error: unknown } {
  const recent = orders.filter((o) => o.ready_at).sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)).slice(0, ORDERS)
  return useQueries({
    queries: recent.map((o) => ({
      queryKey: ['admin', 'activity', o.id, o.status, o.dispatch_status, o.updated_at],
      queryFn: ({ signal }: { signal: AbortSignal }) => Promise.all([orderApi.get(o.id, signal), adminApi.orderDispatch(o.id, signal)]),
      staleTime: o.dispatch_status === 'SEARCHING' ? 0 : Infinity,
      refetchInterval: o.dispatch_status === 'SEARCHING' ? LIVE_REFRESH_MS : (false as const),
    })),
    combine: (results) => ({
      loading: results.some((r) => r.isPending),
      error: results.find((r) => r.error && !r.data)?.error,
      activity: results
        .flatMap((r, i) => (r.data ? dispatchTimeline(...(r.data as [Order, OrderDispatch])).map((event) => ({ order: recent[i], event })) : []))
        .sort((a, b) => Date.parse(a.event.at) - Date.parse(b.event.at))
        .reverse() // rather than sorting downwards, so that events of one instant are turned around too
        .slice(0, 40),
    }),
  })
}
