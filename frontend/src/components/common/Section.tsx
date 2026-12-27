import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** A titled panel. */
export function Section({ title, description, action, className, children }: {
  title: ReactNode
  description?: string
  action?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn('panel min-w-0 p-5', className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{title}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}
