import { Home, Store } from 'lucide-react'
import { Link } from 'react-router-dom'
import { OrderBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import type { OrderListItem } from '@/types/api'
import { formatDateTime, shortId } from '@/utils/format'
import { RiderActions } from './RiderActions'

export function DeliveryCard({ order: o }: { order: OrderListItem }) {
  return (
    <li className="space-y-3 panel p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground">{shortId(o.id)} · {formatDateTime(o.created_at)}</span><OrderBadge status={o.status} />
      </div>
      <p className="flex items-start gap-2"><Store className="mt-0.5 size-4.5 shrink-0 text-muted-foreground" aria-label="Pickup" /><b>{o.restaurant_name}</b></p>
      <p className="flex items-start gap-2"><Home className="mt-0.5 size-4.5 shrink-0 text-muted-foreground" aria-label="Destination" /><span>{o.customer_name}<br /><span className="text-sm text-muted-foreground">{o.delivery_address ?? 'See the pin on the map'}</span></span></p>
      <RiderActions order={o} />
      <Button asChild variant="link" className="px-0"><Link to={`/rider/deliveries/${o.id}`}>Map and details</Link></Button>
    </li>
  )
}
