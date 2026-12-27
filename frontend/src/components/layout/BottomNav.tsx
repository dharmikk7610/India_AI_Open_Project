import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'
import type { NavItem } from '@/routes/navigation'

/** Thumb-reach navigation for roles that live on a phone. */
export function BottomNav({ items, badges = {}, className }: { items: NavItem[]; badges?: Record<string, number | undefined>; className?: string }) {
  return (
    <nav aria-label="Main" className={cn('fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t bg-card pb-[env(safe-area-inset-bottom)]', className)}>
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} className={({ isActive }) => cn('flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground', isActive && 'font-semibold text-primary')}>
          <span className="relative">
            <Icon className="size-5" aria-hidden />
            {!!badges[to] && <span className="absolute -top-1.5 -right-2.5 grid min-w-4.5 place-items-center rounded-full bg-primary px-1 text-[10px] leading-4.5 font-bold text-primary-foreground">{badges[to]}</span>}
          </span>
          {label}
        </NavLink>
      ))}
    </nav>
  )
}
