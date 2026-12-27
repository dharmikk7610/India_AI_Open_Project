import { useQuery } from '@tanstack/react-query'
import { LogOut, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Logo } from '@/components/common/Logo'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { DemoBanner } from '@/demo/DemoBanner'
import { cn } from '@/lib/utils'
import { FULL_BLEED, HOME, NAVIGATION } from '@/routes/navigation'
import { authApi } from '@/services/auth/authApi'
import { useAuthStore } from '@/stores/authStore'
import { usePreferencesStore } from '@/stores/preferencesStore'
import type { Role } from '@/types/api'
import { BottomNav } from './BottomNav'
import { NotificationsMenu } from './NotificationsMenu'
import { PageOutlet } from './PageOutlet'

const TITLE: Record<Role, string> = { CUSTOMER: 'Customer', RESTAURANT: 'Restaurant', RIDER: 'Rider', ADMIN: 'Operations' }

type Badges = Record<string, number | undefined>

/** Sidebar layout for restaurants, riders and admins. */
export function DashboardLayout({ role, badges = {}, status, bottomNav }: {
  role: Role
  /** Counts shown beside navigation entries, by path. */
  badges?: Badges
  status?: ReactNode
  /** Replaces the slide-out menu on small screens. */
  bottomNav?: boolean
}) {
  const [open, setOpen] = useState(false)
  const { sidebarCollapsed, toggleSidebar } = usePreferencesStore()
  const { pathname } = useLocation()
  const fullBleed = FULL_BLEED.includes(pathname)
  const waiting = Object.values(badges).reduce<number>((n, b) => n + (b ?? 0), 0)
  const current = NAVIGATION[role].find((i) => pathname.startsWith(i.to))

  return (
    <div className={cn('flex min-h-dvh', bottomNav && 'pb-16 lg:pb-0')}>
      <aside className={cn('sticky top-0 hidden h-dvh shrink-0 bg-sidebar shadow-[1px_0_0_var(--sidebar-border)] transition-[width] lg:block', sidebarCollapsed ? 'w-18' : 'w-60')}>
        <SidebarMenu role={role} badges={badges} collapsed={sidebarCollapsed} />
      </aside>
      <div className={cn('flex min-w-0 flex-1 flex-col', fullBleed && 'xl:h-dvh')}>
        <DemoBanner />
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 bg-card/95 px-4 shadow-[0_1px_0_var(--sidebar-border)] backdrop-blur lg:px-6">
          <Button variant="ghost" size="icon-sm" className="-ml-2 hidden text-muted-foreground lg:inline-flex" onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Widen the menu' : 'Narrow the menu'}>{sidebarCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}</Button>
          {!bottomNav && (
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="relative -ml-2 lg:hidden" aria-label="Open menu">
                  <Menu />{waiting > 0 && <span className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-brand" />}
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 p-0">
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <SheetDescription className="sr-only">Pages and account</SheetDescription>
                <SidebarMenu role={role} badges={badges} onNavigate={() => setOpen(false)} />
              </SheetContent>
            </Sheet>
          )}
          <Logo className="lg:hidden" compact />
          <p className="truncate text-sm font-medium text-muted-foreground max-sm:hidden">{TITLE[role]}{current && <> <span aria-hidden>/</span> <span className="text-foreground">{current.label}</span></>}</p>
          <div className="ml-auto flex items-center gap-2">
            {status}
            {role !== 'ADMIN' && <NotificationsMenu />}
          </div>
        </header>
        <main className={fullBleed ? 'flex min-h-0 flex-1 flex-col' : 'mx-auto w-full max-w-7xl p-4 lg:p-7'}><PageOutlet /></main>
      </div>
      {bottomNav && <BottomNav items={NAVIGATION[role]} badges={badges} className="lg:hidden" />}
    </div>
  )
}

function SidebarMenu({ role, badges, collapsed, onNavigate }: { role: Role; badges: Badges; collapsed?: boolean; onNavigate?: () => void }) {
  const logout = useAuthStore((s) => s.logout)
  const me = useQuery({ queryKey: ['me'], queryFn: authApi.me, staleTime: 60_000 })
  return (
    <div className="flex h-full flex-col overflow-y-auto px-3 py-4">
      <Link to={HOME[role]} className="mb-5 px-2" onClick={onNavigate}><Logo compact={collapsed} /></Link>
      <nav aria-label="Main" className="flex-1">
        {NAVIGATION[role].map(({ to, label, icon: Icon, group }) => (
          <div key={to}>
            {group && (collapsed ? <hr className="mx-2 my-3 first:hidden" /> : <p className="mt-5 mb-1.5 px-3 text-xs font-medium text-muted-foreground">{group}</p>)}
            <NavLink to={to} onClick={onNavigate} title={collapsed ? label : undefined} className={({ isActive }) => cn(
              'relative mb-0.5 flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
              collapsed && 'justify-center', isActive && 'bg-brand-soft font-semibold text-accent-foreground hover:bg-brand-soft hover:text-accent-foreground')}>
              <Icon className="size-4.5 shrink-0" aria-hidden />
              <span className={collapsed ? 'sr-only' : 'truncate'}>{label}</span>
              {!!badges[to] && <span className={cn('rounded-full bg-primary text-xs font-bold text-primary-foreground tabular-nums', collapsed ? 'absolute top-0.5 right-1 px-1.5 text-[10px]' : 'ml-auto px-2 py-0.5')}>{badges[to]}</span>}
            </NavLink>
          </div>
        ))}
      </nav>
      <div className="mt-4 border-t border-sidebar-border pt-3">
        {!collapsed && <><p className="truncate px-3 text-sm font-semibold">{me.data?.name}</p><p className="mb-1 truncate px-3 text-xs text-muted-foreground">{me.data?.email}</p></>}
        <Button variant="ghost" className={cn('w-full text-muted-foreground', collapsed ? 'px-0' : 'justify-start')} onClick={logout} title={collapsed ? 'Log out' : undefined}>
          <LogOut /> <span className={collapsed ? 'sr-only' : ''}>Log out</span>
        </Button>
      </div>
    </div>
  )
}
