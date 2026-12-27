import { Headset } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Section } from '@/components/common/Section'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { OrderBadge } from '@/components/common/StatusBadge'
import { DelayEvidence } from '@/components/dispatch/DelayEvidence'
import { SupportChat } from '@/components/support/SupportChat'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { useDebounced } from '@/hooks/useDebounced'
import { useOrders } from '@/hooks/useOrders'
import type { OrderListItem } from '@/types/api'
import { formatDateTime, shortId } from '@/utils/format'

export function AdminSupportPage() {
  const [q, setQ] = useState('')
  const [order, setOrder] = useState<OrderListItem | null>(null)
  const search = useDebounced(q.trim().replace(/^#/, ''))
  const orders = useOrders({ q: search || undefined, size: 20 }, LIVE_REFRESH_MS * 2)
  return (
    <>
      <PageHeader title="Support assistant" description="Pick an order, ask what the customer asks, and see why it is late" />
      <div className="grid gap-5 lg:grid-cols-[17rem_1fr] xl:grid-cols-[17rem_1fr_19rem]">
        <section aria-label="Choose an order">
          <Input type="search" aria-label="Search by order ID" placeholder="Start of the order ID" value={q} onChange={(e) => setQ(e.target.value)} className="mb-3" />
          <QueryView query={orders} loading={<div className="grid gap-2"><LoadingCards count={5} className="h-16" /></div>}>
            {(d) => d.orders.length === 0 ? <p className="text-sm text-muted-foreground">No orders match.</p> : (
              <ul className="max-h-64 space-y-2 overflow-y-auto lg:max-h-[65vh]">
                {d.orders.map((o) => (
                  <li key={o.id}><button type="button" aria-pressed={order?.id === o.id} onClick={() => setOrder(o)}
                    className={cn('w-full panel p-3 text-left text-sm hover:bg-muted', order?.id === o.id && 'border-brand bg-brand-soft hover:bg-brand-soft')}>
                    <span className="flex items-center justify-between gap-2"><b className="truncate">{o.customer_name}</b><OrderBadge status={o.status} /></span>
                    <span className="mt-1 block truncate text-xs text-muted-foreground">{shortId(o.id)} · {o.restaurant_name} · {formatDateTime(o.created_at)}</span></button></li>
                ))}
              </ul>
            )}
          </QueryView>
        </section>
        {order ? <section aria-label="Conversation" className="h-[70vh] overflow-hidden panel"><SupportChat key={order.id} orderId={order.id} context={`order ${shortId(order.id)}, ${order.customer_name} from ${order.restaurant_name}`} className="h-full" /></section>
          : <div className="xl:col-span-2"><EmptyState icon={Headset} title="No order selected">Choose one from the list to start.</EmptyState></div>}
        {order && (
          <Section title="Operational analysis" description="Calculated from recorded times, not by the language model" className="self-start lg:col-start-2 xl:col-start-3">
            <DelayEvidence key={order.id} orderId={order.id} />
            <Button asChild variant="outline" className="mt-5 w-full"><Link to={`/admin/orders?order=${order.id}`}>Open dispatch timeline</Link></Button>
          </Section>
        )}
      </div>
    </>
  )
}
