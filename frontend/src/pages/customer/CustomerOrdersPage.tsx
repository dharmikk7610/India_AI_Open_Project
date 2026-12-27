import { ReceiptText } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable } from '@/components/common/DataTable'
import { FilterTabs } from '@/components/common/FilterTabs'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { PeriodSelect } from '@/components/common/PeriodSelect'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { OrderBadge, PaymentBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { periodStart, type Period } from '@/constants/dates'
import { useOrders } from '@/hooks/useOrders'
import type { OrderListItem, OrderStatus } from '@/types/api'
import { formatDateTime, formatMoney, shortId } from '@/utils/format'

const FILTERS = { all: undefined, open: ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP'], delivered: ['DELIVERED'], cancelled: ['CANCELLED'] } satisfies Record<string, OrderStatus[] | undefined>
type Filter = keyof typeof FILTERS

export function CustomerOrdersPage() {
  const [filter, setFilter] = useState<Filter>('all')
  const [page, setPage] = useState(0)
  const [period, setPeriod] = useState<Period>('all')
  const orders = useOrders({ status: FILTERS[filter], since: periodStart(period), page, size: 10 }, 10_000)
  return (
    <>
      <PageHeader title="Your orders" actions={<PeriodSelect value={period} onChange={(p) => { setPeriod(p); setPage(0) }} />} />
      <FilterTabs<Filter> label="Filter orders" value={filter} onChange={(f) => { setFilter(f); setPage(0) }}
        options={[{ value: 'all', label: 'All' }, { value: 'open', label: 'In progress' }, { value: 'delivered', label: 'Delivered' }, { value: 'cancelled', label: 'Cancelled' }]} />
      <QueryView query={orders} loading={<div className="grid gap-3"><LoadingCards /></div>}>
        {(data) => data.orders.length === 0
          ? <EmptyState icon={ReceiptText} title="No orders here" action={<Button asChild><Link to="/customer/restaurants">Browse restaurants</Link></Button>} />
          : (
            <>
              <DataTable<OrderListItem> label="Your orders" rows={data.orders} rowKey={(o) => o.id} card={(o) => <OrderCard order={o} />} columns={[
                { header: 'Order', cell: (o) => <Link to={`/customer/orders/${o.id}`} className="font-mono font-semibold text-primary hover:underline">{shortId(o.id)}</Link> },
                { header: 'Date', cell: (o) => formatDateTime(o.created_at) },
                { header: 'Restaurant', cell: (o) => <span className="font-medium">{o.restaurant_name}</span> },
                { header: 'Items', wide: true, cell: (o) => <span className="line-clamp-2 text-muted-foreground">{o.items}</span> },
                { header: 'Status', cell: (o) => <Badges order={o} /> },
                { header: 'Amount', align: 'right', cell: (o) => formatMoney(o.total) },
                { header: 'Actions', align: 'right', cell: (o) => <Actions order={o} /> },
              ]} />
              <Pagination page={data.page} size={data.size} total={data.total} onPage={setPage} />
            </>
          )}
      </QueryView>
    </>
  )
}

function Badges({ order: o }: { order: OrderListItem }) {
  const paymentMatters = o.payment_status !== 'SUCCEEDED' && !(o.status === 'CANCELLED' && o.payment_status === 'PENDING')
  return <span className="flex flex-wrap gap-1.5"><OrderBadge status={o.status} />{paymentMatters && <PaymentBadge status={o.payment_status} />}</span>
}

function Actions({ order: o }: { order: OrderListItem }) {
  return (
    <span className="inline-flex gap-2">
      {['ACCEPTED', 'READY', 'PICKED_UP'].includes(o.status) && <Button asChild size="sm"><Link to={`/customer/orders/${o.id}/track`}>Track</Link></Button>}
      {o.status === 'PLACED' && o.payment_status !== 'SUCCEEDED' && <Button asChild size="sm"><Link to={`/customer/checkout?order=${o.id}`}>Pay</Link></Button>}
      <Button asChild size="sm" variant="outline"><Link to={`/customer/orders/${o.id}`}>View details</Link></Button>
    </span>
  )
}

function OrderCard({ order: o }: { order: OrderListItem }) {
  return (
    <article className="panel flex h-full flex-col gap-3 p-4">
      <div className="flex justify-between gap-3"><h2 className="truncate font-semibold">{o.restaurant_name}</h2><b className="tabular-nums">{formatMoney(o.total)}</b></div>
      <p className="line-clamp-2 text-sm text-muted-foreground">{o.items}</p>
      <Badges order={o} />
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground"><span className="font-mono">{shortId(o.id)}</span> · {formatDateTime(o.created_at)}</span><Actions order={o} /></div>
    </article>
  )
}
