import { ArrowLeft, Bike, MapPin, Store } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Ago } from '@/components/common/Ago'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { PageHeader } from '@/components/common/PageHeader'
import { ErrorState, LoadingCards, QueryView } from '@/components/common/States'
import { DispatchBadge, OrderBadge } from '@/components/common/StatusBadge'
import { DeliveryMap } from '@/components/maps/DeliveryMap'
import { SupportDialog } from '@/components/support/SupportDialog'
import { ConnectionStatus } from '@/components/tracking/ConnectionStatus'
import { OrderTimeline } from '@/components/tracking/OrderTimeline'
import { Button } from '@/components/ui/button'
import { isFinished } from '@/constants/orders'
import { useOrder } from '@/hooks/useOrders'
import { useOrderTracking } from '@/hooks/useOrderTracking'
import type { Order, OrderStatus, TrackingView } from '@/types/api'
import { shortId } from '@/utils/format'

const HEADLINE: Record<OrderStatus, string> = {
  PLACED: 'Waiting for your payment', ACCEPTED: 'Your food is being prepared', READY: 'Your food is ready', PICKED_UP: 'Your food is on its way',
  DELIVERED: 'Delivered. Enjoy!', CANCELLED: 'This order was cancelled',
}

export function TrackOrderPage() {
  const id = useParams().id ?? ''
  const order = useOrder(id, 15_000)
  const { view, connection, error } = useOrderTracking(id)
  return (
    <QueryView query={order} loading={<div className="grid gap-4"><LoadingCards className="h-40" /></div>}>
      {(o) => {
        const status = view?.status ?? o.status
        return (
          <>
            <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2"><Link to="/customer/orders"><ArrowLeft /> Orders</Link></Button>
            <PageHeader title={HEADLINE[status]} description={<>{o.restaurant_name} · Order <span className="font-mono">{shortId(o.id)}</span></>}
              actions={<><ConnectionStatus state={connection} /><SupportDialog orderId={o.id} restaurant={o.restaurant_name} /></>} />
            {error && <div className="mb-4"><ErrorState error={error} onRetry={() => window.location.reload()} /></div>}
            <div className="grid items-start gap-5 lg:grid-cols-[1fr_21rem]">
              <LiveMap order={o} status={status} view={view} />
              <div className="space-y-4">
                <Rider order={o} status={status} view={view} />
                <section className="panel p-5"><h2 className="mb-4 font-semibold">Progress</h2><OrderTimeline status={status} history={o.history} /></section>
                <section className="panel space-y-3 p-5 text-sm">
                  <p className="flex gap-2.5"><Store className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="From" /> {o.restaurant_name}</p>
                  <p className="flex gap-2.5"><MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="To" /> {o.delivery_address ?? 'The pin on the map'}</p>
                  <Button asChild variant="outline" className="w-full"><Link to={`/customer/orders/${o.id}`}>{status === 'DELIVERED' ? 'Rate and see details' : 'Order details'}</Link></Button>
                </section>
              </div>
            </div>
          </>
        )
      }}
    </QueryView>
  )
}

interface Part { order: Order; status: OrderStatus; view: TrackingView | null }

const riderPoint = (status: OrderStatus, view: TrackingView | null) =>
  !isFinished(status) && view && view.lat !== null && view.lng !== null ? { lat: view.lat, lng: view.lng } : null

function LiveMap({ order: o, status, view }: Part) {
  const restaurant = useMemo(() => ({ lat: o.restaurant_lat, lng: o.restaurant_lng, name: o.restaurant_name }), [o.restaurant_lat, o.restaurant_lng, o.restaurant_name])
  const destination = useMemo(() => ({ lat: o.delivery_lat, lng: o.delivery_lng, label: o.delivery_address ?? 'Delivery address' }), [o.delivery_lat, o.delivery_lng, o.delivery_address])
  const eta = view?.etaMinutes ?? null
  return (
    <div className="relative">
      <ErrorBoundary part="map">
        <DeliveryMap className="h-[52dvh] min-h-80 pb-5 lg:h-[calc(100dvh-15rem)] lg:min-h-[30rem]" pickedUp={status === 'PICKED_UP'} rider={riderPoint(status, view)} restaurant={restaurant} destination={destination} />
      </ErrorBoundary>
      <div aria-live="polite" className="panel absolute top-3 right-3 z-10 px-4 py-3 text-right">
        <p className="text-xs text-muted-foreground">{status === 'DELIVERED' ? 'Order' : 'Estimated arrival'}</p>
        <p className="my-0.5 text-2xl font-bold tabular-nums">{status === 'DELIVERED' ? 'Arrived' : status === 'CANCELLED' ? '–' : eta === null ? 'Not known yet' : `${eta} min`}</p>
        <OrderBadge status={status} />
      </div>
    </div>
  )
}

function Rider({ order: o, status, view }: Part) {
  const rider = riderPoint(status, view)
  return (
    <section className="panel flex gap-3.5 p-5 text-sm">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-primary"><Bike className="size-5" aria-hidden /></span>
      <div className="min-w-0">
        <h2 className="text-xs text-muted-foreground">Your rider</h2>
        {o.rider_name ? (
          <>
            <p className="text-base font-semibold">{o.rider_name}</p>
            {rider ? <p className="text-muted-foreground tabular-nums">{rider.lat.toFixed(5)}, {rider.lng.toFixed(5)}{view?.locationAt && <><br />Updated <Ago at={view.locationAt} /></>}</p>
              : !isFinished(status) && <p className="text-muted-foreground">No current location from the rider.</p>}
          </>
        ) : isFinished(status) ? <p>No rider was assigned.</p>
          : status === 'READY' ? <p className="mt-1"><DispatchBadge status={o.dispatch_status} /></p>
            : <p>We look for a rider as soon as the food is ready.</p>}
      </div>
    </section>
  )
}
