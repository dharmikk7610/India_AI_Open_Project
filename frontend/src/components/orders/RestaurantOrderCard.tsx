import { Link } from 'react-router-dom'
import { OrderBadge, PaymentBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import type { OrderListItem } from '@/types/api'
import { formatDateTime, formatMoney, shortId } from '@/utils/format'
import { DispatchProgress } from './DispatchProgress'
import { RestaurantActions } from './RestaurantActions'

export function RestaurantOrderCard({ order: o }: { order: OrderListItem }) {
  return (
    <article className="flex h-full flex-col gap-3 panel p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="truncate font-semibold">{o.customer_name}</p><p className="text-xs text-muted-foreground">{shortId(o.id)} · {formatDateTime(o.created_at)}</p></div>
        <span className="font-bold">{formatMoney(o.total)}</span>
      </div>
      <p className="line-clamp-3 text-sm">{o.items}</p>
      <div className="flex flex-wrap gap-2">
        <OrderBadge status={o.status} /><PaymentBadge status={o.payment_status} />
      </div>
      {o.status === 'READY' && <DispatchProgress order={o} />}
      <div className="mt-auto flex flex-wrap items-center gap-2 border-t pt-3">
        <RestaurantActions order={o} size="sm" />
        <Button asChild size="sm" variant="ghost" className="ml-auto"><Link to={`/restaurant/orders/${o.id}`}>Details</Link></Button>
      </div>
    </article>
  )
}
