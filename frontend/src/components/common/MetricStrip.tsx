import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'

export interface Metric {
  label: string
  value: ReactNode
  hint?: ReactNode
  /** Colour is reserved for values that need a look. */
  tone?: 'success' | 'pending' | 'info' | 'danger'
  to?: string
}

const TONES = { success: 'text-success', pending: 'text-pending', info: 'text-info', danger: 'text-destructive' }

/** Related figures side by side in one panel. Pass a multiple of four to fill every row. */
export function MetricStrip({ metrics, label }: { metrics: Metric[]; label: string }) {
  return (
    <dl aria-label={label} className="panel grid grid-cols-2 gap-px overflow-hidden bg-border/60 md:grid-cols-4">
      {metrics.map(({ label: name, value, hint, tone, to }) => (
        <div key={name} className={cn('relative bg-card px-4 py-3.5 sm:px-5', to && 'transition-colors hover:bg-muted/60')}>
          <dt className="text-xs font-medium text-muted-foreground">
            {to ? <Link to={to} className="after:absolute after:inset-0 focus-visible:underline focus-visible:outline-none">{name}</Link> : name}
          </dt>
          <dd>
            <span className={cn('mt-0.5 block text-xl font-bold tabular-nums sm:text-2xl', tone && TONES[tone])}>{value}</span>
            {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}
