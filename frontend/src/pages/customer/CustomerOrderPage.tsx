import { useMutation, useQueryClient } from '@tanstack/react-query'
import { MapPinned } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { PageHeader } from '@/components/common/PageHeader'
import { Rating, RatingInput } from '@/components/common/Rating'
import { LoadingCards, QueryView } from '@/components/common/States'
import { OrderBadge } from '@/components/common/StatusBadge'
import { CancelOrder } from '@/components/orders/CancelOrder'
import { OrderItems } from '@/components/orders/OrderItems'
import { PaymentPanel } from '@/components/orders/PaymentPanel'
import { SupportDialog } from '@/components/support/SupportDialog'
import { OrderTimeline } from '@/components/tracking/OrderTimeline'
import { Button } from '@/components/ui/button'
import { useOrder } from '@/hooks/useOrders'
import { orderApi } from '@/services/orders/orderApi'
import type { Order } from '@/types/api'
import { formatDateTime, shortId } from '@/utils/format'

export function CustomerOrderPage() {
  const id = useParams().id ?? ''
  const order = useOrder(id, 5_000)
  return (
    <QueryView query={order} loading={<div className="grid gap-4"><LoadingCards className="h-40" /></div>}>
      {(o) => (
        <>
          <PageHeader title={`Order ${shortId(o.id)}`} description={`${o.restaurant_name} · ${formatDateTime(o.created_at)}`}
            actions={<>
              <OrderBadge status={o.status} />
              {['ACCEPTED', 'READY', 'PICKED_UP'].includes(o.status) && <Button asChild><Link to={`/customer/orders/${o.id}/track`}><MapPinned /> Track live</Link></Button>}
              <SupportDialog orderId={o.id} restaurant={o.restaurant_name} />
              {o.status === 'PLACED' && <CancelOrder order={o} reason="Cancelled by the customer" />}
            </>} />
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <div className="space-y-5">
              {o.status === 'DELIVERED' && <RateOrder order={o} />}
              <section className="panel p-5"><h2 className="mb-4 font-semibold">Progress</h2><OrderTimeline status={o.status} history={o.history} /></section>
            </div>
            <div className="space-y-5">
              <PaymentPanel order={o} />
              <section className="panel p-5">
                <h2 className="mb-3 font-semibold">Items</h2><OrderItems order={o} />
                {o.delivery_address && <p className="mt-4 border-t pt-3 text-sm"><span className="text-muted-foreground">Deliver to</span><br />{o.delivery_address}</p>}
              </section>
            </div>
          </div>
        </>
      )}
    </QueryView>
  )
}

function RateOrder({ order }: { order: Order }) {
  const client = useQueryClient()
  const rate = useMutation({
    mutationFn: (stars: number) => orderApi.rate(order.id, stars),
    onSuccess: (o) => {
      client.setQueryData(['order', o.id], o)
      toast.success('Thanks for rating')
    },
  })
  return (
    <section className="panel p-5">
      <h2 className="mb-2 font-semibold">{order.rating ? 'Your rating' : `How was ${order.restaurant_name}?`}</h2>
      {order.rating ? <Rating value={order.rating} /> : <RatingInput onRate={(n) => rate.mutate(n)} disabled={rate.isPending} />}
    </section>
  )
}
