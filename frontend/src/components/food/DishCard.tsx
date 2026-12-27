import type { ReactNode } from 'react'
import { FoodImage } from '@/components/common/FoodImage'
import { cn } from '@/lib/utils'
import type { MenuItem } from '@/types/api'
import { formatMoney } from '@/utils/format'

export function VegMark({ vegetarian }: { vegetarian: boolean }) {
  return (
    <span role="img" aria-label={vegetarian ? 'Vegetarian' : 'Not vegetarian'}
      className={cn('inline-grid size-4 shrink-0 place-items-center rounded-[3px] border-2', vegetarian ? 'border-success' : 'border-destructive')}>
      <span className={cn('size-1.5 rounded-full', vegetarian ? 'bg-success' : 'bg-destructive')} />
    </span>
  )
}

export function DishCard({ item, note, action }: { item: MenuItem; note?: ReactNode; action: ReactNode }) {
  return (
    <article className={cn('flex gap-4 panel p-3.5', !item.available && 'opacity-70')}>
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="flex items-start gap-2 font-semibold"><span className="mt-1 flex"><VegMark vegetarian={item.vegetarian} /></span> {item.name}</h3>
        {note && <p className="truncate text-xs text-muted-foreground">{note}</p>}
        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{item.description}</p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="font-semibold">{formatMoney(item.price)}</span>
          {action}
        </div>
      </div>
      <FoodImage src={item.image_url} name={item.name} hint={item.category} className="size-24 shrink-0 rounded-lg" />
    </article>
  )
}
