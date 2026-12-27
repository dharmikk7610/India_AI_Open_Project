import { cn } from '@/lib/utils'

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2 text-xl font-extrabold tracking-tight', className)}>
      <img src="/tomato.svg" alt="" className="size-8" />
      <span className={cn('text-brand', compact && 'sr-only')}>tomato</span>
    </span>
  )
}
