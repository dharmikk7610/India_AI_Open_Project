import { Bike } from 'lucide-react'
import { useState } from 'react'
import { DataTable } from '@/components/common/DataTable'
import { FilterTabs } from '@/components/common/FilterTabs'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { AvailabilityBadge } from '@/components/common/StatusBadge'
import { Input } from '@/components/ui/input'
import { useRiders } from '@/hooks/useAdmin'
import type { Rider } from '@/types/api'
import { formatAgo } from '@/utils/format'

const SIZE = 25
type Filter = 'all' | 'available' | 'busy' | 'break' | 'offline'
const TEST: Record<Filter, (r: Rider) => boolean> = {
  all: () => true,
  available: (r) => r.availability_status === 'ONLINE' && r.active_load < r.capacity,
  busy: (r) => r.availability_status === 'ONLINE' && r.active_load >= r.capacity,
  break: (r) => r.availability_status === 'ON_BREAK',
  offline: (r) => r.availability_status === 'OFFLINE',
}
const LABEL: Record<Filter, string> = { all: 'All', available: 'Available', busy: 'At capacity', break: 'Off duty', offline: 'Offline' }

export function AdminRidersPage() {
  const riders = useRiders()
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const all = riders.data ?? []
  return (
    <>
      <PageHeader title="Riders" description={all.length === 500 ? 'The 500 most relevant riders, on duty first' : 'On duty first'}
        actions={<Input type="search" aria-label="Search riders" placeholder="Name or ID" className="w-56" value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} />} />
      <FilterTabs label="Filter riders" value={filter} onChange={(f) => { setFilter(f); setPage(0) }} options={(Object.keys(LABEL) as Filter[]).map((f) => ({ value: f, label: LABEL[f], count: all.filter(TEST[f]).length }))} />
      <QueryView query={riders} loading={<div className="grid gap-2"><LoadingCards count={8} className="h-12" /></div>}>
        {(list) => {
          const term = q.trim().toLowerCase()
          const shown = list.filter(TEST[filter]).filter((r) => !term || r.name.toLowerCase().includes(term) || r.id.startsWith(term))
          return shown.length === 0 ? <EmptyState icon={Bike} title="No riders match" /> : (
            <>
            <DataTable<Rider> label="Riders" rows={shown.slice(page * SIZE, (page + 1) * SIZE)} rowKey={(r) => r.id} columns={[
              { header: 'Rider', cell: (r) => <><b className="font-semibold">{r.name}</b> <span className="font-mono text-xs text-muted-foreground">{r.id.slice(0, 8)}</span></> },
              { header: 'Status', cell: (r) => <AvailabilityBadge status={r.availability_status} /> }, { header: 'Load', align: 'right', cell: (r) => `${r.active_load} of ${r.capacity}` },
              { header: 'Last heartbeat', cell: (r) => (r.last_ping_at ? formatAgo(r.last_ping_at) : 'None in the last hour') },
              { header: 'Delivered today', align: 'right', cell: (r) => r.delivered_since }, { header: 'Delivered', align: 'right', cell: (r) => r.delivered },
              { header: 'Offers accepted', align: 'right', cell: (r) => (r.offers ? `${r.accepted} of ${r.offers}` : '–') },
            ]} />
            <Pagination page={page} size={SIZE} total={shown.length} onPage={setPage} />
            </>
          )
        }}
      </QueryView>
    </>
  )
}
