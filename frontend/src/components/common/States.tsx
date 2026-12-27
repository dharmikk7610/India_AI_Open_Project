import { CircleAlert, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { errorMessage } from '@/services/api/errors'

export function EmptyState({ icon: Icon, title, children, action }: {
  icon: LucideIcon
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card px-6 py-12 text-center">
      <Icon className="mb-1 size-8 text-muted-foreground" aria-hidden />
      <p className="font-semibold">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-2 rounded-xl border border-destructive/30 bg-card px-6 py-10 text-center">
      <CircleAlert className="size-8 text-destructive" aria-hidden />
      <p className="max-w-md font-medium">{errorMessage(error)}</p>
      {onRetry && <Button variant="outline" className="mt-2" onClick={onRetry}>Try again</Button>}
    </div>
  )
}

export function LoadingCards({ count = 3, className = 'h-28' }: { count?: number; className?: string }) {
  return (
    <>
      <span className="sr-only" role="status">Loading</span>
      {Array.from({ length: count }, (_, i) => <Skeleton key={i} className={`rounded-xl ${className}`} />)}
    </>
  )
}

/** Shows exactly one of: loading, error (only when there is nothing to show), or the data. */
export function QueryView<T>({ query, loading, children }: {
  query: { data: T | undefined; error: unknown; refetch: () => unknown }
  loading: ReactNode
  children: (data: T) => ReactNode
}) {
  if (query.data !== undefined) {
    return (
      <>
        {query.error != null && (
          <p role="status" className="mb-3 rounded-lg bg-pending-soft px-3 py-2 text-sm text-pending">
            Could not refresh. Showing the last known data. {errorMessage(query.error)}
          </p>
        )}
        {children(query.data)}
      </>
    )
  }
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  return <>{loading}</>
}
