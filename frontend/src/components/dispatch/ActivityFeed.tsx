import { LoadingCards, ErrorState } from '@/components/common/States'
import { useDispatchActivity } from '@/hooks/useDispatchActivity'
import type { OrderListItem } from '@/types/api'
import { shortId } from '@/utils/format'
import { EventRow } from './EventList'

export function ActivityFeed({ orders, onOrder }: { orders: OrderListItem[]; onOrder: (id: string) => void }) {
  const { activity, loading, error } = useDispatchActivity(orders)
  if (error != null && !activity.length) return <ErrorState error={error} />
  if (!activity.length) return loading ? <div className="grid gap-3"><LoadingCards className="h-10" /></div> : <p className="text-sm text-muted-foreground">No order has been dispatched today.</p>
  return (
    <ol className="space-y-1" aria-label="Dispatch activity, newest first">
      {activity.map(({ order, event }) => (
        <li key={`${order.id}-${event.key}`}>
          <button type="button" onClick={() => onOrder(order.id)} className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
            <EventRow event={event} context={`${shortId(order.id)} ${order.restaurant_name}`} />
          </button>
        </li>
      ))}
    </ol>
  )
}
