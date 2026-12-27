import { Package } from 'lucide-react'
import { useState } from 'react'
import { FilterTabs } from '@/components/common/FilterTabs'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { DeliveryCard } from '@/components/orders/DeliveryCard'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { useOrders } from '@/hooks/useOrders'
import type { OrderStatus } from '@/types/api'

type Filter = 'active' | 'done'
const STATUS: Record<Filter, OrderStatus[]> = { active: ['READY', 'PICKED_UP'], done: ['DELIVERED'] }

export function DeliveriesPage() {
  const [filter, setFilter] = useState<Filter>('active')
  const [page, setPage] = useState(0)
  const orders = useOrders({ status: STATUS[filter], page, size: 10 }, LIVE_REFRESH_MS)
  return (
    <>
      <PageHeader title="Deliveries" />
      <FilterTabs<Filter> label="Filter deliveries" value={filter} onChange={(f) => { setFilter(f); setPage(0) }} options={[{ value: 'active', label: 'Active' }, { value: 'done', label: 'Completed' }]} />
      <QueryView query={orders} loading={<div className="grid gap-4 xl:grid-cols-2"><LoadingCards count={2} className="h-48" /></div>}>
        {(d) => d.orders.length === 0 ? <EmptyState icon={Package} title={filter === 'active' ? 'No active deliveries' : 'No completed deliveries yet'} /> : (
          <><ul className="grid gap-4 xl:grid-cols-2">{d.orders.map((o) => <DeliveryCard key={o.id} order={o} />)}</ul>
            <Pagination page={d.page} size={d.size} total={d.total} onPage={setPage} /></>
        )}
      </QueryView>
    </>
  )
}
