import { useQuery } from '@tanstack/react-query'
import { Store } from 'lucide-react'
import { useState } from 'react'
import { DataTable } from '@/components/common/DataTable'
import { PageHeader } from '@/components/common/PageHeader'
import { Rating } from '@/components/common/Rating'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { Pill } from '@/components/common/StatusBadge'
import { Input } from '@/components/ui/input'
import { adminApi } from '@/services/admin/adminApi'
import type { AdminRestaurant } from '@/types/api'
import { formatMoney, startOfToday } from '@/utils/format'

export function AdminRestaurantsPage() {
  const since = startOfToday()
  const restaurants = useQuery({ queryKey: ['admin', 'restaurants', since], queryFn: () => adminApi.restaurants(since), refetchInterval: 15_000 })
  const [q, setQ] = useState('')
  return (
    <>
      <PageHeader title="Restaurants" description={restaurants.data?.length === 200 ? 'The 200 busiest today' : 'Busiest today first'}
        actions={<Input type="search" aria-label="Search restaurants" placeholder="Name or cuisine" className="w-56" value={q} onChange={(e) => setQ(e.target.value)} />} />
      <QueryView query={restaurants} loading={<div className="grid gap-2"><LoadingCards count={8} className="h-12" /></div>}>
        {(list) => {
          const term = q.trim().toLowerCase()
          const shown = list.filter((r) => `${r.name} ${r.cuisine}`.toLowerCase().includes(term))
          return shown.length === 0 ? <EmptyState icon={Store} title="No restaurants match" /> : (
            <DataTable<AdminRestaurant> label="Restaurants" rows={shown} rowKey={(r) => r.id} columns={[
              { header: 'Restaurant', cell: (r) => <><b className="font-semibold">{r.name}</b><span className="block text-xs text-muted-foreground">{[r.cuisine, r.address].filter(Boolean).join(' · ')}</span></> },
              { header: 'Status', cell: (r) => <Pill tone={r.open ? 'success' : 'neutral'}>{r.open ? 'Taking orders' : 'Closed'}</Pill> }, { header: 'Rating', cell: (r) => <Rating value={r.rating} /> },
              { header: 'Dishes', align: 'right', cell: (r) => r.menu_items }, { header: 'Open orders', align: 'right', cell: (r) => r.open_orders },
              { header: 'Orders today', align: 'right', cell: (r) => r.orders }, { header: 'Revenue today', align: 'right', cell: (r) => formatMoney(r.revenue) },
            ]} />
          )
        }}
      </QueryView>
    </>
  )
}
