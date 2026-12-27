import { Star } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Rating({ value, count }: { value: number | null; count?: number }) {
  if (value === null) return <span className="text-xs font-medium text-muted-foreground">No ratings yet</span>
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold" aria-label={`Rated ${value} out of 5`}>
      <Star className="size-3.5 fill-pending text-pending" aria-hidden />
      {value.toFixed(1)}
      {count !== undefined && <span className="font-normal text-muted-foreground">({count})</span>}
    </span>
  )
}

export function RatingInput({ onRate, disabled }: { onRate: (stars: number) => void; disabled?: boolean }) {
  return (
    <div className="flex gap-1" role="group" aria-label="Rate this order">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" disabled={disabled} onClick={() => onRate(n)} aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
          className={cn('group rounded-md p-1.5 text-muted-foreground hover:text-pending focus-visible:text-pending disabled:opacity-50')}>
          <Star className="size-7 group-hover:fill-current" />
        </button>
      ))}
    </div>
  )
}
