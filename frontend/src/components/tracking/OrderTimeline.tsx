import { Check, X } from 'lucide-react'
import { ORDER_FLOW } from '@/constants/orders'
import { cn } from '@/lib/utils'
import type { OrderHistoryEntry, OrderStatus } from '@/types/api'
import { formatTime } from '@/utils/format'

const STEP: Record<string, string> = {
  PLACED: 'Order placed',
  ACCEPTED: 'Accepted, food is being prepared',
  READY: 'Food is ready',
  PICKED_UP: 'Picked up by the rider',
  DELIVERED: 'Delivered',
}

export function OrderTimeline({ status, history }: { status: OrderStatus; history: OrderHistoryEntry[] }) {
  const at = new Map(history.map((h) => [h.to, h]))
  const steps = status === 'CANCELLED' ? [...ORDER_FLOW.filter((s) => at.has(s)), 'CANCELLED' as const] : ORDER_FLOW
  const current = steps.indexOf(status)
  return (
    <ol className="space-y-0">
      {steps.map((step, i) => {
        const done = i <= current
        const cancelled = step === 'CANCELLED'
        const entry = at.get(step)
        return (
          <li key={step} aria-current={i === current ? 'step' : undefined} className="relative flex gap-3 pb-5 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden className={cn('absolute top-6 bottom-0 left-[11px] w-0.5', i < current ? 'bg-success' : 'bg-border')} />}
            <span aria-hidden className={cn('z-10 grid size-6 shrink-0 place-items-center rounded-full border-2 bg-card',
              done && 'border-success bg-success text-white', i === current && !['DELIVERED', 'CANCELLED'].includes(step) && 'border-brand bg-brand',
              cancelled && 'border-destructive bg-destructive')}>
              {cancelled ? <X className="size-3.5" /> : done && <Check className="size-3.5" />}
            </span>
            <div className="min-w-0 pt-0.5">
              <p className={cn('text-sm', done ? 'font-semibold' : 'text-muted-foreground')}>{cancelled ? 'Cancelled' : STEP[step]}</p>
              {entry && <p className="text-xs text-muted-foreground">{formatTime(entry.at)}{cancelled && entry.reason ? ` · ${entry.reason}` : ''}</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
