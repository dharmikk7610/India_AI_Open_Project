import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { DelayEvidence } from '@/components/dispatch/DelayEvidence'
import { EventRow } from '@/components/dispatch/EventList'
import { LoadingCards, QueryView } from '@/components/common/States'
import { DispatchBadge, OrderBadge, PaymentBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { isFinished } from '@/constants/orders'
import { useRedispatch } from '@/hooks/useAdmin'
import { useOrder } from '@/hooks/useOrders'
import { adminApi } from '@/services/admin/adminApi'
import { dispatchTimeline } from '@/utils/dispatchTimeline'
import { formatDateTime } from '@/utils/format'
import { CancelOrder } from './CancelOrder'
import { OrderItems } from './OrderItems'

/** Everything operations needs to know about one order. */
export function OrderInspector({ orderId }: { orderId: string }) {
  const order = useOrder(orderId, LIVE_REFRESH_MS)
  const dispatch = useQuery({ queryKey: ['admin', 'dispatch', orderId], queryFn: ({ signal }) => adminApi.orderDispatch(orderId, signal), refetchInterval: LIVE_REFRESH_MS })
  const redispatch = useRedispatch()
  return (
    <QueryView query={order} loading={<div className="grid gap-3"><LoadingCards className="h-24" /></div>}>
      {(o) => (
        <div className="space-y-6 text-sm">
          <div className="flex flex-wrap gap-2"><OrderBadge status={o.status} /><PaymentBadge status={o.payment_status} />{o.status !== 'CANCELLED' && <DispatchBadge status={o.dispatch_status} />}</div>
          {(['PLACED', 'ACCEPTED', 'READY'].includes(o.status)) && (
            <div className="flex flex-wrap gap-2">
              {o.status === 'READY' && o.dispatch_status === 'FAILED' && <Button size="sm" disabled={redispatch.isPending} onClick={() => redispatch.mutate(o.id)}><RefreshCw /> Search for a rider again</Button>}
              <CancelOrder order={o} size="sm" reason="Cancelled by operations" />
            </div>
          )}
          <dl className="grid grid-cols-2 gap-3">
            <Fact label="Order ID" wide><span className="font-mono text-xs break-all">{o.id}</span></Fact>
            <Fact label="Restaurant">{o.restaurant_name}</Fact><Fact label="Customer">{o.customer_name}</Fact>
            <Fact label="Rider">{o.rider_name ?? 'Not assigned'}</Fact>
            <Fact label="ETA">{isFinished(o.status) ? 'Finished' : dispatch.data?.tracking.etaMinutes != null ? `${dispatch.data.tracking.etaMinutes} min` : 'Not known'}</Fact>
            {dispatch.data && !!dispatch.data.offers.length && <Fact label="Riders offered">{dispatch.data.offers.length}</Fact>}
            {dispatch.data && !!dispatch.data.attempts.length && <Fact label="Dispatch attempts">{dispatch.data.attempts.length}</Fact>}
            <Fact label="Placed">{formatDateTime(o.created_at)}</Fact><Fact label="Deliver to">{o.delivery_address ?? `${o.delivery_lat}, ${o.delivery_lng}`}</Fact>
          </dl>
          <Block title="Dispatch timeline">
            <QueryView query={dispatch} loading={<LoadingCards count={2} className="h-10" />}>
              {(d) => {
                const events = dispatchTimeline(o, d)
                return events.length ? <ol className="space-y-3">{events.map((e) => <li key={e.key}><EventRow event={e} /></li>)}</ol>
                  : <p className="text-muted-foreground">Dispatch starts when the restaurant marks the order ready.</p>
              }}
            </QueryView>
          </Block>
          <Block title="Delay analysis"><DelayEvidence orderId={orderId} /></Block>
          <Block title="Items"><OrderItems order={o} /></Block>
        </div>
      )}
    </QueryView>
  )
}

const Fact = ({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) => (
  <div className={wide ? 'col-span-2' : ''}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-medium">{children}</dd></div>
)
const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="border-t pt-4"><h3 className="mb-2 font-semibold">{title}</h3>{children}</section>
)
