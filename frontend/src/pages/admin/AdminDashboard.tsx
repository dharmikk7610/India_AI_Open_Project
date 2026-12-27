import { useQuery } from '@tanstack/react-query'
import { CircleCheck, MapPinned, RefreshCw } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { OrdersPerHour } from '@/components/charts/charts'
import { MetricStrip } from '@/components/common/MetricStrip'
import { PageHeader } from '@/components/common/PageHeader'
import { Section } from '@/components/common/Section'
import { LoadingCards, QueryView } from '@/components/common/States'
import { DispatchBadge, Pill } from '@/components/common/StatusBadge'
import { ActivityFeed } from '@/components/dispatch/ActivityFeed'
import { Button } from '@/components/ui/button'
import { useAnalytics, useOverview, useRedispatch } from '@/hooks/useAdmin'
import { useOrders } from '@/hooks/useOrders'
import { adminApi } from '@/services/admin/adminApi'
import type { Overview } from '@/types/api'
import { formatAgo, formatMoney, formatMs, shortId, startOfToday } from '@/utils/format'

export function AdminDashboard() {
  const overview = useOverview()
  const analytics = useAnalytics()
  const today = useOrders({ since: startOfToday(), size: 30 }, 10_000)
  const navigate = useNavigate()
  return (
    <>
      <PageHeader title="Overview" description="Today across the platform" actions={<Button asChild><Link to="/admin/dispatch"><MapPinned /> Open live dispatch</Link></Button>} />
      <QueryView query={overview} loading={<LoadingCards count={1} className="h-44" />}>
        {(o) => (
          <MetricStrip label="Key figures" metrics={[
            { label: 'Orders today', value: o.orders, hint: `${formatMoney(o.revenue)} delivered`, to: '/admin/orders' },
            { label: 'Active deliveries', value: o.active_deliveries, hint: 'Rider assigned or on the way', to: '/admin/dispatch' },
            { label: 'Awaiting dispatch', value: o.awaiting_dispatch, tone: o.awaiting_dispatch ? 'pending' : undefined, hint: o.failed_assignments ? `${o.failed_assignments} more without a rider` : 'None without a rider', to: '/admin/dispatch' },
            { label: 'Average dispatch time', value: o.average_dispatch_ms === null ? '–' : formatMs(o.average_dispatch_ms), hint: 'Food ready to rider assigned', to: '/admin/analytics' },
            { label: 'Available riders', value: o.available_riders, hint: 'Online with room', to: '/admin/riders' },
            { label: 'Busy riders', value: o.busy_riders, hint: 'Online at full capacity', to: '/admin/riders' },
            { label: 'Offline riders', value: o.offline_riders, hint: `${o.on_break_riders} more off duty`, to: '/admin/riders' },
            { label: 'Completed deliveries', value: o.completed, hint: `${o.cancelled} cancelled`, to: '/admin/orders' },
          ]} />
        )}
      </QueryView>
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[1fr_23rem]">
        <div className="grid min-w-0 gap-5">
          <NeedsAttention overview={overview.data} />
          <QueryView query={analytics} loading={<LoadingCards count={1} className="h-80" />}>{(a) => <OrdersPerHour data={a.orders_per_hour} />}</QueryView>
          <SystemHealth />
        </div>
        <Section title="Dispatch activity" description="Latest events of today" className="lg:sticky lg:top-20">
          <div className="-mx-2 max-h-[38rem] overflow-y-auto">
            <QueryView query={today} loading={<div className="grid gap-3"><LoadingCards className="h-10" /></div>}>
              {(t) => <ActivityFeed orders={t.orders} onOrder={(id) => navigate(`/admin/orders?order=${id}`)} />}
            </QueryView>
          </div>
        </Section>
      </div>
    </>
  )
}

function NeedsAttention({ overview }: { overview?: Overview }) {
  const waiting = !!overview && overview.failed_assignments + overview.awaiting_dispatch > 0
  const orders = useOrders({ status: ['READY'], size: 50 }, 10_000)
  const redispatch = useRedispatch()
  const list = orders.data?.orders.filter((o) => o.dispatch_status !== 'ASSIGNED').sort((a, b) => a.dispatch_status.localeCompare(b.dispatch_status)).slice(0, 5) ?? []
  return (
    <Section title="Needs attention" description="Ready orders without a rider">
      {!orders.data ? <QueryView query={orders} loading={<LoadingCards count={1} className="h-12" />}>{() => null}</QueryView>
        : !list.length ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><CircleCheck className="size-4 text-success" aria-hidden /> {waiting ? 'See live dispatch for the waiting orders.' : 'Every ready order has a rider.'}</p> : (
          <ul className="divide-y divide-border/70">
            {list.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                <div className="min-w-40 flex-1 text-sm"><Link to={`/admin/orders?order=${o.id}`} className="-my-1.5 inline-block py-1.5 font-semibold hover:underline">{o.restaurant_name}</Link>
                  <p className="text-xs text-muted-foreground"><span className="font-mono">{shortId(o.id)}</span>{o.ready_at && ` · ready ${formatAgo(o.ready_at)}`}</p></div>
                <DispatchBadge status={o.dispatch_status} />
                {o.dispatch_status === 'FAILED' && <Button size="sm" variant="outline" disabled={redispatch.isPending} onClick={() => redispatch.mutate(o.id)}><RefreshCw /> Search again</Button>}
              </li>
            ))}
          </ul>
        )}
    </Section>
  )
}

function SystemHealth() {
  const invariants = useQuery({ queryKey: ['admin', 'invariants'], queryFn: adminApi.invariants, refetchInterval: 30_000 })
  const queues = useQuery({ queryKey: ['admin', 'queues'], queryFn: adminApi.queues, refetchInterval: 15_000 })
  return (
    <Section title="System health" description="Safety checks of the dispatch engine, and messages waiting in its queues">
      <div className="grid gap-x-10 gap-y-4 text-sm sm:grid-cols-2">
        <QueryView query={invariants} loading={<LoadingCards count={1} />}>
          {(i) => <ul className="space-y-2">{([['Orders with two riders', i.orders_with_two_riders], ['Riders over capacity', i.riders_over_capacity], ['Riders with a wrong load', i.riders_with_wrong_load]] as const).map(([label, n]) => (
            <li key={label} className="flex justify-between gap-2"><span>{label}</span><Pill tone={n ? 'danger' : 'success'}>{n}</Pill></li>))}</ul>}
        </QueryView>
        <QueryView query={queues} loading={<LoadingCards count={1} />}>
          {(q) => <ul className="space-y-2">{Object.entries(q).map(([name, n]) => <li key={name} className="flex justify-between gap-2"><span className="min-w-0 truncate font-mono text-xs">{name}</span><b className="tabular-nums">{n ?? 'unknown'}</b></li>)}</ul>}
        </QueryView>
      </div>
    </Section>
  )
}
