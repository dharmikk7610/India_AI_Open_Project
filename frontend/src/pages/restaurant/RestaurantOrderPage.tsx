import { ArrowLeft } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { LoadingCards, QueryView } from '@/components/common/States'
import { OrderBadge, PaymentBadge } from '@/components/common/StatusBadge'
import { DispatchProgress } from '@/components/orders/DispatchProgress'
import { OrderItems } from '@/components/orders/OrderItems'
import { RestaurantActions } from '@/components/orders/RestaurantActions'
import { OrderTimeline } from '@/components/tracking/OrderTimeline'
import { Button } from '@/components/ui/button'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { useOrder } from '@/hooks/useOrders'
import { formatDateTime, shortId } from '@/utils/format'

export function RestaurantOrderPage() {
  const order = useOrder(useParams().id ?? '', LIVE_REFRESH_MS)
  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2"><Link to="/restaurant/orders"><ArrowLeft /> Orders</Link></Button>
      <QueryView query={order} loading={<div className="grid gap-4"><LoadingCards className="h-40" /></div>}>
        {(o) => (
          <>
            <PageHeader title={`Order ${shortId(o.id)}`} description={formatDateTime(o.created_at)} actions={<RestaurantActions order={o} />} />
            <div className="grid items-start gap-5 lg:grid-cols-2">
              <section className="panel p-5"><h2 className="mb-3 font-semibold">Items</h2><OrderItems order={o} /></section>
              <section className="space-y-4 panel p-5">
                <div className="flex flex-wrap gap-2"><OrderBadge status={o.status} /><PaymentBadge status={o.payment_status} /></div>
                <DispatchProgress order={o} />
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-muted-foreground">Customer</dt><dd className="font-medium">{o.customer_name}</dd></div>
                  <div><dt className="text-muted-foreground">Rider</dt><dd className="font-medium">{o.rider_name ?? 'Not assigned'}</dd></div>
                </dl>
                <OrderTimeline status={o.status} history={o.history} />
              </section>
            </div>
          </>
        )}
      </QueryView>
    </>
  )
}
