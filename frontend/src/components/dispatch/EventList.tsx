import { Check, Clock3, Hourglass, X, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useNow } from '@/hooks/useNow'
import { cn } from '@/lib/utils'
import type { DispatchEvent, EventState } from '@/utils/dispatchTimeline'
import { formatTimeSeconds } from '@/utils/format'

const STATE: Record<EventState, { icon: LucideIcon; label: string; style: string }> = {
  success: { icon: Check, label: 'Done', style: 'bg-success-soft text-success' },
  pending: { icon: Hourglass, label: 'Pending', style: 'bg-pending-soft text-pending' },
  expired: { icon: Clock3, label: 'Expired', style: 'bg-muted text-muted-foreground' },
  failed: { icon: X, label: 'Failed', style: 'bg-destructive/10 text-destructive' },
}

export function EventRow({ event: e, context }: { event: DispatchEvent; context?: ReactNode }) {
  const { icon: Icon, label, style } = STATE[e.state]
  return (
    <div className="flex gap-3 text-sm">
      <span className={cn('mt-0.5 grid size-6 shrink-0 place-items-center rounded-full', style)}><Icon className="size-3.5" aria-label={label} /></span>
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline justify-between gap-2"><span className="font-medium">{e.title}</span><time dateTime={e.at} className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatTimeSeconds(e.at)}</time></p>
        {(e.detail || context) && <p className="truncate text-xs text-muted-foreground">{context}{context && e.detail && ' · '}{e.detail}</p>}
        {e.expiresAt && <p className="text-xs font-semibold text-pending"><OfferCountdown expiresAt={e.expiresAt} /></p>}
      </div>
    </div>
  )
}

/** Time left on an offer, by this device's clock. The backend decides when it is really over. */
export function OfferCountdown({ expiresAt }: { expiresAt: string }) {
  const left = Math.ceil((Date.parse(expiresAt) - useNow(500)) / 1000)
  return <span role="timer">{left > 0 ? `Expires in ${left} s` : 'Time is up, waiting for the backend'}</span>
}
