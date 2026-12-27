import { Package, Radio } from 'lucide-react'
import { Link } from 'react-router-dom'
import { MetricStrip } from '@/components/common/MetricStrip'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { AvailabilityBadge } from '@/components/common/StatusBadge'
import { DutyCard } from '@/components/layout/DutyCard'
import { ACTIVE } from '@/components/layout/RiderDutyProvider'
import { DeliveryCard } from '@/components/orders/DeliveryCard'
import { Button } from '@/components/ui/button'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { useRiderDuty } from '@/hooks/riderDuty'
import { useOffers } from '@/hooks/useOffers'
import { useOrders } from '@/hooks/useOrders'
import { useRider } from '@/hooks/useRider'

export function RiderDashboard() {
  const rider = useRider()
  const { onDuty } = useRiderDuty()
  const offers = useOffers(onDuty)
  const active = useOrders({ status: ACTIVE }, LIVE_REFRESH_MS)
  const waiting = onDuty ? offers.data?.length ?? 0 : 0
  return (
    <div className="space-y-6">
      <PageHeader title={rider.data ? `Hello, ${rider.data.name}` : 'Dashboard'} actions={rider.data && <AvailabilityBadge status={rider.data.availability_status} />} />
      <DutyCard />
      {waiting > 0 && (
        <Button asChild size="lg" className="w-full"><Link to="/rider/offers"><Radio /> {waiting} {waiting === 1 ? 'offer is' : 'offers are'} waiting for your answer</Link></Button>
      )}
      <section>
        <h2 className="mb-3 text-lg font-bold">Active deliveries</h2>
        <QueryView query={active} loading={<LoadingCards count={1} className="h-48" />}>
          {(d) => d.orders.length === 0 ? <EmptyState icon={Package} title="Nothing to deliver right now">Accepted offers show up here.</EmptyState>
            : <ul className="grid gap-4 xl:grid-cols-2">{d.orders.map((o) => <DeliveryCard key={o.id} order={o} />)}</ul>}
        </QueryView>
      </section>
      <QueryView query={rider} loading={<LoadingCards count={1} className="h-24" />}>
        {(r) => (
          <MetricStrip label="Your day" metrics={[
            { label: 'Delivered today', value: r.delivered_since, hint: `${r.delivered} in total` },
            { label: 'Active orders', value: r.active_load, hint: 'Accepted, not delivered' },
            { label: 'Free capacity', value: `${Math.max(0, r.capacity - r.active_load)} of ${r.capacity}`, hint: 'Orders at once' },
            { label: 'Offers accepted', value: r.offers ? `${Math.round((r.accepted / r.offers) * 100)}%` : '–', hint: `${r.accepted} of ${r.offers}` },
          ]} />
        )}
      </QueryView>
    </div>
  )
}
