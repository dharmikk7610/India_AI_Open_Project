import { Check, PackageCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSetOrderStatus } from '@/hooks/useOrders'
import type { Order, OrderListItem } from '@/types/api'
import { CancelOrder } from './CancelOrder'

/** Offers only the steps a restaurant may take next. The API checks every one of them again. */
export function RestaurantActions({ order, size }: { order: Order | OrderListItem; size?: 'sm' }) {
  const setStatus = useSetOrderStatus()
  const paid = order.payment_status === 'SUCCEEDED'
  return (
    <div className="flex flex-wrap items-center gap-2">
      {order.status === 'PLACED' && (paid
        ? <Button size={size} disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: order.id, status: 'ACCEPTED' })}><Check /> Accept</Button>
        : <span className="text-sm text-muted-foreground">Can be accepted after payment</span>)}
      {order.status === 'ACCEPTED' && (
        <Button size={size} disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: order.id, status: 'READY' })}><PackageCheck /> Mark ready</Button>
      )}
      {(order.status === 'PLACED' || order.status === 'ACCEPTED') && <CancelOrder order={order} size={size} reason="Cancelled by the restaurant" />}
    </div>
  )
}
