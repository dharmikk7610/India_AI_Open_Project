import { Maximize2, Minimize2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { LoadingCards, QueryView } from '@/components/common/States'
import { AvailabilityBadge, DispatchBadge, OrderBadge } from '@/components/common/StatusBadge'
import { ActivityFeed } from '@/components/dispatch/ActivityFeed'
import { DispatchMap, type Selection } from '@/components/maps/DispatchMap'
import { PIN_COLORS } from '@/components/maps/icons'
import { OrderInspector } from '@/components/orders/OrderInspector'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { useOverview, useRiders } from '@/hooks/useAdmin'
import { useNow } from '@/hooks/useNow'
import { useOrders } from '@/hooks/useOrders'
import { cn } from '@/lib/utils'
import type { Order, OrderListItem, Overview, Rider } from '@/types/api'
import { formatAgo, formatMs, shortId, startOfToday } from '@/utils/format'

const LEGEND = [
  ['Rider available', PIN_COLORS.success], ['At capacity', PIN_COLORS.info], ['Offline or off duty', PIN_COLORS.muted],
  ['Order waiting', PIN_COLORS.pending], ['No rider found', PIN_COLORS.brand], ['Order assigned', PIN_COLORS.dark],
]
const RANK = { FAILED: 0, SEARCHING: 1, NONE: 1, ASSIGNED: 2 }
const LIVE_STATUSES: Order['status'][] = ['READY', 'PICKED_UP']
const FLOATING = 'panel z-10 xl:absolute xl:top-4 xl:bottom-4 xl:flex xl:flex-col xl:overflow-hidden max-xl:mx-4'

/** The map fills the page; what to do about it floats on top. Below 1280 px the panels move under the map. */
export function DispatchPage() {
  useEffect(() => { document.title = 'Live dispatch · Tomato' }, [])
  const overview = useOverview()
  const riders = useRiders()
  const live = useOrders({ status: LIVE_STATUSES, size: 100 }, LIVE_REFRESH_MS)
  const today = useOrders({ since: startOfToday(), size: 30 }, LIVE_REFRESH_MS * 2)
  const [selection, setSelection] = useState<Selection>(null)
  const [showOffline, setShowOffline] = useState(false)
  const [full, setFull] = useFullScreen()
  const shown = useMemo(() => riders.data?.filter((r) => showOffline || r.availability_status === 'ONLINE' || r.id === selection?.id) ?? [], [riders.data, showOffline, selection?.id])
  const orders = useMemo(() => live.data?.orders ?? [], [live.data])
  const rider = selection?.kind === 'rider' ? riders.data?.find((r) => r.id === selection.id) : undefined
  const openOrder = useCallback((id: string) => setSelection({ kind: 'order', id }), [])
  const hidden = (live.data?.total ?? 0) - orders.length

  return (
    <div className={cn('flex flex-1 flex-col gap-4 bg-background max-xl:pb-6 xl:relative xl:min-h-0', full && 'fixed inset-0 z-40 overflow-y-auto xl:fixed xl:h-dvh')}>
      <h1 className="sr-only">Live dispatch</h1>
      <div className="h-[55dvh] shrink-0 xl:absolute xl:inset-0 xl:h-auto">
        <ErrorBoundary part="map">
          <DispatchMap riders={shown} orders={orders} selection={selection} onSelect={setSelection} className="dispatch-map size-full rounded-none" />
        </ErrorBoundary>
      </div>

      <aside aria-label="Orders and activity" className={cn(FLOATING, 'xl:left-4 xl:w-88')}>
        {overview.data && <Summary overview={overview.data} />}
        <Tabs defaultValue="queue" className="min-h-0 flex-1 gap-0">
          <TabsList className="mx-4 mt-3"><TabsTrigger value="queue">Orders ({live.data?.total ?? '…'})</TabsTrigger><TabsTrigger value="activity">Activity</TabsTrigger></TabsList>
          <TabsContent value="queue" className="min-h-0 overflow-y-auto p-4 max-xl:max-h-[28rem]">
            <QueryView query={live} loading={<div className="grid gap-2"><LoadingCards className="h-16" /></div>}>
              {() => <><OrderList orders={orders} selected={selection?.id} onOrder={openOrder} />{hidden > 0 && <p className="mt-3 text-xs text-muted-foreground">{hidden} older orders are not shown.</p>}</>}
            </QueryView>
          </TabsContent>
          <TabsContent value="activity" className="min-h-0 overflow-y-auto p-3 max-xl:max-h-[28rem]">
            <QueryView query={today} loading={<div className="grid gap-2"><LoadingCards className="h-10" /></div>}>{(t) => <ActivityFeed orders={t.orders} onOrder={openOrder} />}</QueryView>
          </TabsContent>
        </Tabs>
      </aside>

      {selection && (
        <aside aria-label="Details" className={cn(FLOATING, 'max-xl:-order-1 max-xl:mt-4 xl:right-4 xl:w-96')}>
          <div className="flex items-center justify-between border-b border-border/70 py-2.5 pr-2.5 pl-5">
            <h2 className="truncate font-semibold">{selection.kind === 'rider' ? rider?.name ?? 'Rider' : `Order ${shortId(selection.id)}`}</h2>
            <Button variant="ghost" size="icon-sm" aria-label="Close details" onClick={() => setSelection(null)}><X /></Button>
          </div>
          <div className="min-h-0 overflow-y-auto p-5">
            {selection.kind === 'order' ? <OrderInspector key={selection.id} orderId={selection.id} />
              : rider ? <RiderDetails rider={rider} orders={orders.filter((o) => o.rider_id === rider.id)} onOrder={openOrder} />
                : <p className="text-sm text-muted-foreground">This rider is no longer listed.</p>}
          </div>
        </aside>
      )}

      <div className={cn('panel z-10 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-xs max-xl:order-first max-xl:mx-4 max-xl:mt-4 xl:absolute xl:bottom-4 xl:left-96 xl:ml-4', selection ? 'xl:right-[26rem]' : 'xl:right-20')}>
        {LEGEND.map(([label, color]) => <span key={label} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: color }} aria-hidden /> {label}</span>)}
        <label className="ml-auto flex cursor-pointer items-center gap-2 font-medium"><input type="checkbox" className="size-4 accent-primary" checked={showOffline} onChange={(e) => setShowOffline(e.target.checked)} /> Show riders off duty</label>
        <Button variant="outline" size="sm" className="hidden xl:inline-flex" onClick={() => setFull(!full)}>{full ? <><Minimize2 /> Exit full screen</> : <><Maximize2 /> Full screen</>}</Button>
      </div>
      {riders.error != null && !riders.data && <p role="alert" className="panel z-10 mx-4 bg-card p-3 text-sm text-destructive xl:absolute xl:top-4 xl:left-96">Rider positions could not be loaded. Trying again…</p>}
    </div>
  )
}

function useFullScreen(): [boolean, (on: boolean) => void] {
  const [full, setFull] = useState(false)
  useEffect(() => {
    const sync = () => { if (!document.fullscreenElement) setFull(false) } // also when leaving with Esc
    document.addEventListener('fullscreenchange', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      if (document.fullscreenElement) void document.exitFullscreen()
    }
  }, [])
  return [full, (on) => {
    setFull(on)
    // Without browser support the page still covers the menu and header.
    if (on) document.documentElement.requestFullscreen?.().catch(() => {})
    else if (document.fullscreenElement) void document.exitFullscreen()
  }]
}

function Summary({ overview: o }: { overview: Overview }) {
  const figures: [string, ReactNode, string?][] = [
    ['Waiting', o.awaiting_dispatch, o.awaiting_dispatch ? 'text-pending' : ''], ['Failed', o.failed_assignments, o.failed_assignments ? 'text-destructive' : ''],
    ['Delivering', o.active_deliveries], ['Free riders', o.available_riders, 'text-success'], ['Busy riders', o.busy_riders],
    ['Avg. dispatch', o.average_dispatch_ms === null ? '–' : formatMs(o.average_dispatch_ms)],
  ]
  return (
    <dl className="grid grid-cols-3 gap-x-3 gap-y-2 border-b border-border/70 px-5 py-3.5">
      {figures.map(([label, value, tone]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className={cn('text-lg leading-tight font-bold tabular-nums', tone)}>{value}</dd></div>)}
    </dl>
  )
}

function OrderList({ orders, selected, onOrder }: { orders: OrderListItem[]; selected?: string; onOrder: (id: string) => void }) {
  if (!orders.length) return <p className="text-sm text-muted-foreground">No orders are ready or on the way.</p>
  return (
    <ul className="space-y-1.5">
      {orders.toSorted((a, b) => RANK[a.dispatch_status] - RANK[b.dispatch_status]).map((o) => (
        <li key={o.id}>
          <button type="button" aria-pressed={selected === o.id} onClick={() => onOrder(o.id)} className="w-full rounded-lg bg-muted/50 p-3 text-left text-sm transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none aria-pressed:bg-brand-soft">
            <span className="flex justify-between gap-2"><b className="truncate">{o.restaurant_name}</b><span className="font-mono text-xs text-muted-foreground">{shortId(o.id)}</span></span>
            <span className="mt-1.5 flex flex-wrap items-center gap-2">{o.dispatch_status === 'ASSIGNED' ? <><OrderBadge status={o.status} /><span className="text-xs text-muted-foreground">{o.rider_name}</span></> : <DispatchBadge status={o.dispatch_status} />}
              {o.ready_at && <span className="ml-auto text-xs text-muted-foreground">ready {formatAgo(o.ready_at)}</span>}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function RiderDetails({ rider: r, orders, onOrder }: { rider: Rider; orders: OrderListItem[]; onOrder: (id: string) => void }) {
  const now = useNow(1_000)
  const facts: [string, string][] = [
    ['Last heartbeat', r.last_ping_at ? formatAgo(r.last_ping_at, now) : 'None in the last hour'],
    ['Position', r.lat !== null && r.lng !== null ? `${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}` : 'Unknown'],
    ['Delivered today', String(r.delivered_since)], ['Offers accepted', r.offers ? `${r.accepted} of ${r.offers}` : 'None received'],
  ]
  return (
    <div className="space-y-5 text-sm">
      <AvailabilityBadge status={r.availability_status} />
      <div>
        <p className="mb-1.5 flex justify-between"><span className="text-xs text-muted-foreground">Active load</span><b className="tabular-nums">{r.active_load} of {r.capacity}</b></p>
        <div className="flex gap-1" aria-hidden>{Array.from({ length: r.capacity }, (_, i) => <span key={i} className={cn('h-2 flex-1 rounded-full', i < r.active_load ? 'bg-info' : 'bg-muted')} />)}</div>
      </div>
      <dl className="grid grid-cols-2 gap-3">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
      <p className="font-mono text-xs break-all text-muted-foreground">{r.id}</p>
      <section className="border-t border-border/70 pt-4"><h3 className="mb-2 font-semibold">Assigned orders</h3>
        {orders.length ? <OrderList orders={orders} onOrder={onOrder} /> : <p className="text-muted-foreground">None right now.</p>}</section>
    </div>
  )
}
