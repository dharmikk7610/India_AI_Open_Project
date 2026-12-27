import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { DailyRevenue, DelayDistribution, DeliveryTime, DispatchLatency, LatencyDistribution, OrdersPerHour } from '@/components/charts/charts'
import { Meter } from '@/components/charts/Meter'
import { FilterTabs } from '@/components/common/FilterTabs'
import { PageHeader } from '@/components/common/PageHeader'
import { LoadingCards, QueryView } from '@/components/common/States'
import { useAnalytics, useOverview } from '@/hooks/useAdmin'
import { adminApi } from '@/services/admin/adminApi'

const WINDOWS = { '60': 'Last hour', '1440': 'Last 24 hours', '10080': 'Last 7 days' }

export function AnalyticsPage() {
  const analytics = useAnalytics()
  const overview = useOverview()
  const [minutes, setMinutes] = useState<keyof typeof WINDOWS>('1440')
  const metrics = useQuery({ queryKey: ['admin', 'metrics', minutes], queryFn: ({ signal }) => adminApi.metrics(Number(minutes), signal), refetchInterval: 30_000, placeholderData: keepPreviousData })
  const performance = useQuery({ queryKey: ['admin', 'performance'], queryFn: adminApi.riderPerformance, staleTime: 60_000 })
  const loading = <LoadingCards count={1} className="h-80" />
  return (
    <div className="space-y-9">
      <div>
        <PageHeader title="Analytics" description="Calculated from recorded orders, offers and assignments" />
        <h2 className="mb-3 text-lg font-bold">Demand</h2>
        <QueryView query={analytics} loading={loading}>{(a) => <div className="grid gap-5 lg:grid-cols-2"><OrdersPerHour data={a.orders_per_hour} /><DailyRevenue data={a.daily_revenue} /></div>}</QueryView>
      </div>
      <section>
        <h2 className="mb-3 text-lg font-bold">Dispatch</h2>
        <FilterTabs label="Period of the latency distribution" value={minutes} onChange={setMinutes} options={(Object.keys(WINDOWS) as (keyof typeof WINDOWS)[]).map((w) => ({ value: w, label: WINDOWS[w] }))} />
        <div className="grid gap-5 lg:grid-cols-2">
          <QueryView query={metrics} loading={loading}>{(m) => <LatencyDistribution metrics={m} />}</QueryView>
          <QueryView query={analytics} loading={loading}>{(a) => <DispatchLatency data={a.dispatch_latency} />}</QueryView>
        </div>
      </section>
      <section>
        <h2 className="mb-3 text-lg font-bold">Delivery</h2>
        <div className="grid gap-5 lg:grid-cols-2">
          <QueryView query={overview} loading={loading}>{(o) => <Meter title="Completion rate" description="Finished orders of today that were delivered" part={o.completed} whole={o.completed + o.cancelled} unit="finished orders were delivered" empty="No order has finished today." />}</QueryView>
          <QueryView query={analytics} loading={loading}>{(a) => <Meter title="Rider utilization" description="Capacity in use among riders online now" part={a.used_capacity} whole={a.online_capacity} unit="delivery slots in use" empty="No rider is online." />}</QueryView>
          <QueryView query={performance} loading={loading}>{(p) => <DeliveryTime riders={p} />}</QueryView>
          <QueryView query={analytics} loading={loading}>{(a) => <DelayDistribution data={a.delays} />}</QueryView>
        </div>
      </section>
    </div>
  )
}
