import { ChevronDown, LogOut, MapPin, ReceiptText, Search, ShoppingBag, User } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Logo } from '@/components/common/Logo'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { DemoBanner } from '@/demo/DemoBanner'
import { useDebounced } from '@/hooks/useDebounced'
import { NAVIGATION } from '@/routes/navigation'
import { useAuthStore } from '@/stores/authStore'
import { cartCount, useCartStore } from '@/stores/cartStore'
import { usePreferencesStore } from '@/stores/preferencesStore'
import { BottomNav } from './BottomNav'
import { DeliveryLocationDialog } from './DeliveryLocationDialog'
import { PageOutlet } from './PageOutlet'

export function CustomerLayout() {
  const logout = useAuthStore((s) => s.logout)
  const count = useCartStore((s) => cartCount(s.lines))
  const delivery = usePreferencesStore((s) => s.delivery)
  return (
    <div className="flex min-h-dvh flex-col pb-16 md:pb-0">
      <DemoBanner />
      <header className="sticky top-0 z-30 bg-card/95 shadow-[0_1px_0_var(--sidebar-border)] backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 md:flex-nowrap md:gap-5">
          <Link to="/customer/dashboard" aria-label="Tomato home"><Logo className="max-sm:[&>span]:sr-only" /></Link>
          <DeliveryLocationDialog>
            <Button variant="ghost" className="min-w-0 flex-1 justify-start px-2 md:max-w-60 md:flex-none">
              <MapPin className="text-brand" />
              <span className="truncate">{delivery?.address ?? 'Set delivery location'}</span><ChevronDown className="text-muted-foreground" />
            </Button>
          </DeliveryLocationDialog>
          <div className="order-last w-full md:order-none md:w-auto md:flex-1"><SearchBox /></div>
          <nav aria-label="Account" className="ml-auto flex items-center gap-1">
            <Button asChild variant="ghost" className="hidden md:inline-flex"><Link to="/customer/orders"><ReceiptText /> Orders</Link></Button>
            <Button asChild variant="ghost" size="icon" className="relative">
              <Link to="/customer/cart" aria-label={`Cart, ${count} ${count === 1 ? 'item' : 'items'}`}>
                <ShoppingBag />
                {count > 0 && <span className="absolute top-0.5 right-0.5 grid min-w-4.5 place-items-center rounded-full bg-primary px-1 text-[10px] leading-4.5 font-bold text-primary-foreground">{count}</span>}
              </Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Account menu"><User /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem asChild><Link to="/customer/profile"><User /> Profile</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/customer/orders"><ReceiptText /> Orders</Link></DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={logout}><LogOut /> Log out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6"><PageOutlet /></main>
      <BottomNav items={NAVIGATION.CUSTOMER} className="md:hidden" />
    </div>
  )
}

function SearchBox() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const current = params.get('q') ?? ''
  const [draft, setDraft] = useState(current)
  const [synced, setSynced] = useState(current)
  if (synced !== current) { // the address bar changed, for example through a category link
    setSynced(current)
    setDraft(current)
  }
  // On the results page, results follow the typing. Elsewhere, Enter opens that page.
  const onResults = useLocation().pathname === '/customer/restaurants'
  const settled = useDebounced(draft.trim(), 350)
  useEffect(() => {
    if (onResults && settled === draft.trim() && settled !== current) navigate(settled ? `?q=${encodeURIComponent(settled)}` : '?', { replace: true })
  }, [settled, draft, current, onResults, navigate])
  return (
    <form role="search" className="relative" onSubmit={(e: FormEvent) => {
      e.preventDefault()
      const q = draft.trim()
      navigate(q ? `/customer/restaurants?q=${encodeURIComponent(q)}` : '/customer/restaurants')
    }}>
      <Search className="absolute top-3 left-3 size-4 text-muted-foreground" aria-hidden />
      <Input type="search" aria-label="Search restaurants and dishes" placeholder="Search restaurants, cuisines or dishes" className="pl-9"
        value={draft} onChange={(e) => setDraft(e.target.value)} />
    </form>
  )
}
