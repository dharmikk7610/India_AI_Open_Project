import { ClipboardList } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable } from '@/components/common/DataTable'
import { FilterTabs } from '@/components/common/FilterTabs'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { PeriodSelect } from '@/components/common/PeriodSelect'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { OrderBadge, PaymentBadge } from '@/components/common/StatusBadge'
import { DispatchProgress } from '@/components/orders/DispatchProgress'
import { RestaurantActions } from '@/components/orders/RestaurantActions'
import { RestaurantOrderCard } from '@/components/orders/RestaurantOrderCard'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { periodStart, type Period } from '@/constants/dates'
import { useOrders } from '@/hooks/useOrders'
import type { OrderListItem, OrderStatus } from '@/types/api'
import { formatDateTime, formatMoney, shortId } from '@/utils/format'

type Filter = 'ALL' | OrderStatus

/** The backend has one state for "accepted" and "preparing": food is prepared from the moment of acceptance. */
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'ALL', label: 'All' }, { value: 'PLACED', label: 'Placed' }, { value: 'ACCEPTED', label: 'Accepted, preparing' },
  { value: 'READY', label: 'Ready' }, { value: 'PICKED_UP', label: 'On the way' }, { value: 'DELIVERED', label: 'Delivered' }, { value: 'CANCELLED', label: 'Cancelled' },
]

export function RestaurantOrdersPage() {
  const [filter, setFilter] = useState<Filter>('ALL')
  const [page, setPage] = useState(0)
  const [period, setPeriod] = useState<Period>('all')
  const orders = useOrders({ status: filter === 'ALL' ? undefined : [filter], since: periodStart(period), page, size: 12 }, LIVE_REFRESH_MS)
  return (
    <>
      <PageHeader title="Orders" description="New orders appear without reloading" actions={<PeriodSelect value={period} onChange={(p) => { setPeriod(p); setPage(0) }} />} />
      <FilterTabs label="Filter orders" options={FILTERS} value={filter} onChange={(f) => { setFilter(f); setPage(0) }} />
      <QueryView query={orders} loading={<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"><LoadingCards count={6} className="h-48" /></div>}>
        {(data) => data.orders.length === 0 ? <EmptyState icon={ClipboardList} title="No orders here" /> : (
          <>
            <DataTable<OrderListItem> label="Orders" rows={data.orders} rowKey={(o) => o.id} card={(o) => <RestaurantOrderCard order={o} />} columns={[
              { header: 'Order', cell: (o) => <Link to={`/restaurant/orders/${o.id}`} className="font-mono font-semibold text-primary hover:underline">{shortId(o.id)}</Link> },
              { header: 'Created', cell: (o) => formatDateTime(o.created_at) },
              { header: 'Customer', cell: (o) => <span className="font-medium">{o.customer_name}</span> },
              { header: 'Items', wide: true, cell: (o) => <span className="line-clamp-2">{o.items}</span> },
              { header: 'Amount', align: 'right', cell: (o) => formatMoney(o.total) },
              { header: 'Payment', cell: (o) => <PaymentBadge status={o.payment_status} /> },
              { header: 'Status', cell: (o) => (o.status === 'READY' ? <div className="w-60"><DispatchProgress order={o} /></div> : <OrderBadge status={o.status} />) },
              { header: 'Actions', align: 'right', cell: (o) => <span className="flex justify-end"><RestaurantActions order={o} size="sm" /></span> },
            ]} />
            <Pagination page={data.page} size={data.size} total={data.total} onPage={setPage} />
          </>
        )}
      </QueryView>
    </>
  )
}
