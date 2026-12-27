import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol aria-label="Progress" className="mb-6 flex items-center gap-2 text-sm">
      {steps.map((step, i) => (
        <li key={step} aria-current={i === current ? 'step' : undefined} className={cn('flex items-center gap-2', i > 0 && 'before:h-px before:w-5 before:bg-border sm:before:w-10', i <= current ? 'font-semibold' : 'text-muted-foreground')}>
          <span className={cn('grid size-6 place-items-center rounded-full text-xs', i < current ? 'bg-success text-white' : i === current ? 'bg-primary text-primary-foreground' : 'bg-muted')}>{i < current ? <Check className="size-3.5" aria-label="Done" /> : i + 1}</span>
          {step}
        </li>
      ))}
    </ol>
  )
}
