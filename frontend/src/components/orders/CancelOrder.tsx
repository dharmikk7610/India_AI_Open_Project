import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { useSetOrderStatus } from '@/hooks/useOrders'
import type { Order, OrderListItem } from '@/types/api'

export function CancelOrder({ order, reason, size }: { order: Order | OrderListItem; reason: string; size?: 'sm' }) {
  const setStatus = useSetOrderStatus()
  return (
    <ConfirmDialog destructive title="Cancel this order?" confirm="Cancel order" cancel="Keep order"
      trigger={<Button variant="outline" size={size} className="text-destructive" disabled={setStatus.isPending}>Cancel order</Button>}
      description={order.payment_status === 'SUCCEEDED' ? 'It cannot be reopened. The test payment is marked for refund; no real money is involved.' : 'It cannot be reopened.'}
      onConfirm={() => setStatus.mutate({ id: order.id, status: 'CANCELLED', reason })} />
  )
}
