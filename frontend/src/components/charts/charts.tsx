import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { DELAY_LABEL } from '@/constants/orders'
import type { Analytics, DelayReason, DispatchMetrics, RiderPerformance } from '@/types/api'
import { formatMoney, formatMoneyShort, formatMs, formatTime } from '@/utils/format'
import { ChartCard } from './ChartCard'

const RED = '#E94B35'
const BLUE = '#2A6FB0'
const AXIS = { fontSize: 12, fill: '#6B625C' }
const GRID = { stroke: '#EFE9E2', vertical: false }
const MARGIN = { top: 8, right: 8, bottom: 0, left: 0 }

interface Hover {
  active?: boolean
  label?: string | number
  payload?: readonly { name?: string | number; value?: unknown; color?: string }[]
}

function HoverCard({ active, label, payload, format }: Hover & { format: (n: number) => string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-semibold">{label}</p>
      {payload.map((p) => (
        <p key={String(p.name)} className="flex items-center gap-1.5">
          <span className="size-2 rounded-sm" style={{ background: p.color }} /> {p.name}: <b>{format(Number(p.value))}</b>
        </p>
      ))}
    </div>
  )
}

export function OrdersPerHour({ data }: { data: Analytics['orders_per_hour'] }) {
  const rows = data.map((d) => ({ ...d, label: formatTime(d.hour) }))
  return (
    <ChartCard title="Orders per hour" description="Orders placed today, and how many of them were delivered" empty="No orders yet today"
      table={{ head: ['Hour', 'Placed', 'Delivered'], rows: rows.map((r) => [r.label, r.orders, r.delivered]) }}
      legend={[{ label: 'Placed', color: RED }, { label: 'Delivered', color: BLUE }]}>
      <ResponsiveContainer>
        <BarChart data={rows} margin={MARGIN} barGap={2} accessibilityLayer>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
          <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} width={36} />
          <Tooltip cursor={{ fill: '#F5F0EA' }} content={(p) => <HoverCard {...(p as Hover)} format={String} />} />
          <Bar isAnimationActive={false} dataKey="orders" name="Placed" fill={RED} radius={[4, 4, 0, 0]} maxBarSize={24} />
          <Bar isAnimationActive={false} dataKey="delivered" name="Delivered" fill={BLUE} radius={[4, 4, 0, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export function DispatchLatency({ data }: { data: Analytics['dispatch_latency'] }) {
  const rows = data.map((d) => ({ ...d, label: formatTime(d.hour) }))
  return (
    <ChartCard title="Dispatch time" description="From food ready to rider assigned, by hour" empty="No orders dispatched yet today"
      table={{ head: ['Hour', 'Typical (p50)', 'Slowest 5% (p95)'], rows: rows.map((r) => [r.label, formatMs(r.p50_ms), formatMs(r.p95_ms)]) }}
      legend={[{ label: 'Typical (p50)', color: BLUE }, { label: 'Slowest 5% (p95)', color: RED }]}>
      <ResponsiveContainer>
        <LineChart data={rows} margin={MARGIN} accessibilityLayer>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} padding={{ left: 16, right: 16 }} />
          <YAxis tickFormatter={formatMs} tick={AXIS} tickLine={false} axisLine={false} width={56} />
          <Tooltip content={(p) => <HoverCard {...(p as Hover)} format={formatMs} />} />
          <Line dataKey="p50_ms" name="Typical (p50)" stroke={BLUE} strokeWidth={2} dot={{ r: 4, fill: BLUE, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />
          <Line dataKey="p95_ms" name="Slowest 5% (p95)" stroke={RED} strokeWidth={2} dot={{ r: 4, fill: RED, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export function DelayDistribution({ data }: { data: Analytics['delays'] }) {
  const rows = Object.entries(data.reasons)
    .map(([reason, orders]) => ({ label: DELAY_LABEL[reason as DelayReason | 'ON_TIME'] ?? reason, orders }))
    .sort((a, b) => b.orders - a.orders)
  return (
    <ChartCard title="Delays" description={`Main reason per order, latest ${data.sampled} orders of today`} empty="No orders yet today"
      table={{ head: ['Reason', 'Orders'], rows: rows.map((r) => [r.label, r.orders]) }}>
      <ResponsiveContainer>
        <BarChart data={rows} layout="vertical" margin={{ ...MARGIN, right: 36 }} accessibilityLayer>
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis type="category" dataKey="label" tick={AXIS} tickLine={false} axisLine={false} width={132} />
          <Tooltip cursor={{ fill: '#F5F0EA' }} content={(p) => <HoverCard {...(p as Hover)} format={String} />} />
          <Bar isAnimationActive={false} dataKey="orders" name="Orders" fill={RED} radius={[0, 4, 4, 0]} maxBarSize={20}>
            <LabelList dataKey="orders" position="right" fontSize={12} fill="#2B2623" />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export function DailyRevenue({ data }: { data: Analytics['daily_revenue'] }) {
  const day = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric' })
  const rows = data.map((d) => ({ ...d, label: day.format(new Date(`${d.day}T00:00`)) }))
  return (
    <ChartCard title="Daily revenue" description="Value of delivered orders, last 7 days" empty="No data"
      table={{ head: ['Day', 'Revenue', 'Delivered orders'], rows: rows.map((r) => [r.label, formatMoney(r.revenue), r.orders]) }}>
      <ResponsiveContainer>
        <BarChart data={rows} margin={MARGIN} accessibilityLayer>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
          <YAxis tickFormatter={formatMoneyShort} tick={AXIS} tickLine={false} axisLine={false} width={56} />
          <Tooltip cursor={{ fill: '#F5F0EA' }} content={(p) => <HoverCard {...(p as Hover)} format={formatMoney} />} />
          <Bar isAnimationActive={false} dataKey="revenue" name="Revenue" fill={RED} radius={[4, 4, 0, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export function LatencyDistribution({ metrics: m }: { metrics: DispatchMetrics }) {
  const steps = [['Half of orders within', 'p50'], ['95% within', 'p95'], ['99% within', 'p99'], ['Slowest', 'max']] as const
  const rows = m.ready_to_assigned.samples || m.ready_to_first_offer.samples
    ? steps.map(([label, key]) => ({ label, offer: m.ready_to_first_offer[key], assigned: m.ready_to_assigned[key] })) : []
  const text = (n: number | null) => (n === null ? '–' : formatMs(n))
  return (
    <ChartCard title="Dispatch latency distribution" description={`${m.ready_to_assigned.samples} assigned orders, measured from food ready`} empty="No orders were dispatched in this period"
      table={{ head: ['Share', 'First offer', 'Rider assigned'], rows: rows.map((r) => [r.label, text(r.offer), text(r.assigned)]) }}
      legend={[{ label: 'First offer sent', color: BLUE }, { label: 'Rider assigned', color: RED }]}>
      <ResponsiveContainer>
        <BarChart data={rows} layout="vertical" margin={{ ...MARGIN, right: 56 }} barGap={2} accessibilityLayer>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" tick={AXIS} tickLine={false} axisLine={false} width={132} />
          <Tooltip cursor={{ fill: '#F5F0EA' }} content={(p) => <HoverCard {...(p as Hover)} format={formatMs} />} />
          <Bar isAnimationActive={false} dataKey="offer" name="First offer sent" fill={BLUE} radius={[0, 4, 4, 0]} maxBarSize={14}><LabelList dataKey="offer" position="right" fontSize={11} fill="#2B2623" formatter={(v) => formatMs(Number(v))} /></Bar>
          <Bar isAnimationActive={false} dataKey="assigned" name="Rider assigned" fill={RED} radius={[0, 4, 4, 0]} maxBarSize={14}><LabelList dataKey="assigned" position="right" fontSize={11} fill="#2B2623" formatter={(v) => formatMs(Number(v))} /></Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export function DeliveryTime({ riders }: { riders: RiderPerformance[] }) {
  const minutes = (n: number) => `${n.toFixed(1)} min`
  const all = riders.filter((r): r is RiderPerformance & { average_delivery_minutes: number } => r.average_delivery_minutes !== null)
  const deliveries = all.reduce((n, r) => n + r.delivered, 0)
  const average = deliveries ? all.reduce((n, r) => n + r.average_delivery_minutes * r.delivered, 0) / deliveries : 0
  const rows = all.slice(0, 6).map((r) => ({ label: r.name, minutes: r.average_delivery_minutes }))
  return (
    <ChartCard title="Average delivery time" description={deliveries ? `${minutes(average)} from rider assigned to delivered, over ${deliveries} deliveries. Busiest riders below.` : 'From rider assigned to delivered'} empty="No deliveries yet"
      table={{ head: ['Rider', 'Average', 'Deliveries'], rows: all.map((r) => [`${r.name} (${r.rider_id.slice(0, 8)})`, minutes(r.average_delivery_minutes), r.delivered]) }}>
      <ResponsiveContainer>
        <BarChart data={rows} layout="vertical" margin={{ ...MARGIN, right: 68 }} accessibilityLayer>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" tick={AXIS} tickLine={false} axisLine={false} width={132} />
          <Tooltip cursor={{ fill: '#F5F0EA' }} content={(p) => <HoverCard {...(p as Hover)} format={minutes} />} />
          <Bar isAnimationActive={false} dataKey="minutes" name="Average" fill={RED} radius={[0, 4, 4, 0]} maxBarSize={20}><LabelList dataKey="minutes" position="right" fontSize={12} fill="#2B2623" formatter={(v) => minutes(Number(v))} /></Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
