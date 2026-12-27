import { ArrowLeft } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { LoadingCards, QueryView } from '@/components/common/States'
import { OrderBadge } from '@/components/common/StatusBadge'
import { DeliveryMap } from '@/components/maps/DeliveryMap'
import { OrderItems } from '@/components/orders/OrderItems'
import { RiderActions } from '@/components/orders/RiderActions'
import { OrderTimeline } from '@/components/tracking/OrderTimeline'
import { Button } from '@/components/ui/button'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { isFinished } from '@/constants/orders'
import { useRiderDuty } from '@/hooks/riderDuty'
import { useOrder } from '@/hooks/useOrders'
import { shortId } from '@/utils/format'

export function DeliveryPage() {
  const order = useOrder(useParams().id ?? '', LIVE_REFRESH_MS)
  const { onDuty, position } = useRiderDuty()
  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2"><Link to="/rider/deliveries"><ArrowLeft /> Deliveries</Link></Button>
      <QueryView query={order} loading={<div className="grid gap-4"><LoadingCards className="h-40" /></div>}>
        {(o) => (
          <>
            <PageHeader title={`Delivery ${shortId(o.id)}`} actions={<OrderBadge status={o.status} />} />
            <div className="grid items-start gap-5 lg:grid-cols-[1fr_24rem]">
              <div className="space-y-4">
                {!isFinished(o.status) && !onDuty && <p role="status" className="rounded-lg bg-pending-soft px-4 py-3 text-sm text-pending">You are off duty, so the customer cannot see where you are.</p>}
                <DeliveryMap className="h-72 pb-5 lg:h-[28rem]" pickedUp={o.status === 'PICKED_UP'} rider={isFinished(o.status) ? null : position}
                  restaurant={{ lat: o.restaurant_lat, lng: o.restaurant_lng, name: o.restaurant_name }}
                  destination={{ lat: o.delivery_lat, lng: o.delivery_lng, label: o.delivery_address ?? 'Delivery address' }} />
                <RiderActions order={o} />
              </div>
              <div className="space-y-4">
                <section className="space-y-3 panel p-5 text-sm">
                  <p><span className="text-muted-foreground">Pick up from</span><br /><b>{o.restaurant_name}</b></p>
                  <p><span className="text-muted-foreground">Deliver to</span><br /><b>{o.customer_name}</b><br />{o.delivery_address ?? 'See the pin on the map'}</p>
                </section>
                <section className="panel p-5"><h2 className="mb-3 font-semibold">Items</h2><OrderItems order={o} /></section>
                <section className="panel p-5"><OrderTimeline status={o.status} history={o.history} /></section>
              </div>
            </div>
          </>
        )}
      </QueryView>
    </>
  )
}
