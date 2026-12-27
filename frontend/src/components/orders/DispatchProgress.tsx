import { Check, LoaderCircle, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Order, OrderListItem } from '@/types/api'

/** Where the search for a rider stands, as the backend reports it. Only for orders that are ready or later. */
export function DispatchProgress({ order: o }: { order: Pick<Order | OrderListItem, 'status' | 'dispatch_status' | 'rider_name'> }) {
  if (o.status !== 'READY' && o.status !== 'PICKED_UP' && o.status !== 'DELIVERED') return null
  if (o.dispatch_status === 'FAILED') {
    return <p role="status" className="flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> No rider was found. Operations can restart the search.</p>
  }
  const assigned = o.dispatch_status === 'ASSIGNED'
  const collected = o.status !== 'READY'
  const steps = [
    { label: assigned ? 'Rider found' : 'Finding a rider', done: assigned, active: !assigned },
    { label: assigned && !collected ? `${o.rider_name ?? 'Rider'} is coming` : 'Rider comes', done: collected, active: assigned && !collected },
    { label: 'Collected', done: collected, active: false },
  ]
  return (
    <ol role="status" aria-label="Dispatch progress" className="grid grid-cols-3 gap-1.5 text-xs">
      {steps.map((s) => (
        <li key={s.label} className={cn('min-w-0', !s.done && !s.active && 'text-muted-foreground')}>
          <span aria-hidden className={cn('mb-1.5 block h-1.5 rounded-full', s.done ? 'bg-success' : s.active ? 'animate-pulse bg-pending' : 'bg-muted')} />
          <span className="flex items-center gap-1">
            {s.done ? <Check className="size-3.5 shrink-0 text-success" aria-label="Done:" /> : s.active && <LoaderCircle className="size-3.5 shrink-0 animate-spin text-pending" aria-label="In progress:" />}
            <span className="truncate font-medium" title={s.label}>{s.label}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}
