import { ClipboardList, Search } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { DataTable } from '@/components/common/DataTable'
import { FilterTabs } from '@/components/common/FilterTabs'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { PeriodSelect } from '@/components/common/PeriodSelect'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { DispatchBadge, OrderBadge, PaymentBadge } from '@/components/common/StatusBadge'
import { OrderInspector } from '@/components/orders/OrderInspector'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { periodStart, type Period } from '@/constants/dates'
import { ORDER_FLOW, STATUS_LABEL } from '@/constants/orders'
import { useDebounced } from '@/hooks/useDebounced'
import { useOrders } from '@/hooks/useOrders'
import type { OrderListItem, OrderStatus } from '@/types/api'
import { formatDateTime, formatMoney, shortId } from '@/utils/format'

type Filter = 'ALL' | OrderStatus

export function AdminOrdersPage() {
  const [params, setParams] = useSearchParams()
  const selected = params.get('order')
  const [filter, setFilter] = useState<Filter>('ALL')
  const [page, setPage] = useState(0)
  const [q, setQ] = useState('')
  const [period, setPeriod] = useState<Period>('all')
  const search = useDebounced(q.trim().replace(/^#/, ''))
  const orders = useOrders({ status: filter === 'ALL' ? undefined : [filter], since: periodStart(period), q: search || undefined, page, size: 20 }, LIVE_REFRESH_MS)
  return (
    <>
      <PageHeader title="Orders" actions={<><PeriodSelect value={period} onChange={(p) => { setPeriod(p); setPage(0) }} />
        <div className="relative"><Search className="absolute top-3 left-3 size-4 text-muted-foreground" aria-hidden />
          <Input type="search" aria-label="Search by order ID" placeholder="Start of the order ID" className="w-60 pl-9" value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} /></div></>} />
      <FilterTabs<Filter> label="Filter orders" value={filter} onChange={(f) => { setFilter(f); setPage(0) }}
        options={[{ value: 'ALL', label: 'All' }, ...[...ORDER_FLOW, 'CANCELLED' as const].map((s) => ({ value: s, label: STATUS_LABEL[s] }))]} />
      <QueryView query={orders} loading={<div className="grid gap-2"><LoadingCards count={8} className="h-12" /></div>}>
        {(d) => d.orders.length === 0 ? <EmptyState icon={ClipboardList} title="No orders match" /> : (
          <>
            <DataTable<OrderListItem> label="Orders" rows={d.orders} rowKey={(o) => o.id} selected={selected} columns={[
              { header: 'Order', cell: (o) => <button type="button" onClick={() => setParams({ order: o.id })} className="rounded font-mono text-sm font-semibold text-primary hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">{shortId(o.id)}</button> },
              { header: 'Placed', cell: (o) => formatDateTime(o.created_at) },
              { header: 'Restaurant', cell: (o) => o.restaurant_name }, { header: 'Customer', cell: (o) => o.customer_name }, { header: 'Rider', cell: (o) => o.rider_name ?? '–' },
              { header: 'Status', cell: (o) => <OrderBadge status={o.status} /> }, { header: 'Payment', cell: (o) => <PaymentBadge status={o.payment_status} /> },
              { header: 'Dispatch', cell: (o) => (o.dispatch_status === 'NONE' ? '–' : <DispatchBadge status={o.dispatch_status} />) }, { header: 'Total', align: 'right', cell: (o) => formatMoney(o.total) },
            ]} />
            <Pagination page={d.page} size={d.size} total={d.total} onPage={setPage} />
          </>
        )}
      </QueryView>
      <Sheet open={!!selected} onOpenChange={(open) => { if (!open) setParams({}) }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader><SheetTitle>Order {selected && shortId(selected)}</SheetTitle><SheetDescription>Dispatch, delay and progress</SheetDescription></SheetHeader>
          <div className="px-4 pb-6">{selected && <OrderInspector key={selected} orderId={selected} />}</div>
        </SheetContent>
      </Sheet>
    </>
  )
}
