import { cn } from '@/lib/utils'
import type { ConnectionState } from '@/services/tracking/trackingApi'

const TEXT: Record<ConnectionState, string> = {
  connecting: 'Connecting…', live: 'Live', reconnecting: 'Reconnecting…', closed: 'Tracking finished', failed: 'Tracking unavailable',
}

export function ConnectionStatus({ state }: { state: ConnectionState }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-semibold">
      <span aria-hidden className={cn('size-2 rounded-full', state === 'live' ? 'animate-pulse bg-success'
        : state === 'failed' ? 'bg-destructive' : state === 'closed' ? 'bg-muted-foreground' : 'animate-pulse bg-pending')} />
      {TEXT[state]}
    </span>
  )
}
