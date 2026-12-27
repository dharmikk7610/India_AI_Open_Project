import { useQuery } from '@tanstack/react-query'
import { Clock, MapPin, ShoppingBag, UtensilsCrossed } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { FoodImage } from '@/components/common/FoodImage'
import { PageHeader } from '@/components/common/PageHeader'
import { Rating } from '@/components/common/Rating'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { AddToCart } from '@/components/food/AddToCart'
import { CartPanel } from '@/components/food/CartPanel'
import { DishCard } from '@/components/food/DishCard'
import { Button } from '@/components/ui/button'
import { restaurantApi } from '@/services/restaurants/restaurantApi'
import { cartCount, cartTotal, useCartStore } from '@/stores/cartStore'
import { usePreferencesStore } from '@/stores/preferencesStore'
import type { MenuItem, Restaurant } from '@/types/api'
import { formatDistance, formatMoney } from '@/utils/format'

export function RestaurantPage() {
  const id = useParams().id ?? ''
  const delivery = usePreferencesStore((s) => s.delivery)
  const near = delivery ? { lat: delivery.lat, lng: delivery.lng } : undefined
  const restaurant = useQuery({ queryKey: ['restaurant', id, near], queryFn: () => restaurantApi.get(id, near) })
  const menu = useQuery({ queryKey: ['menu', id], queryFn: () => restaurantApi.menu(id) })
  return (
    <QueryView query={restaurant} loading={<div className="grid gap-4"><LoadingCards className="h-40" /></div>}>
      {(r) => (
        <>
          <FoodImage src={r.image_url} name={r.cuisine || r.name} className="h-44 w-full rounded-2xl md:h-60" />
          <div className="mt-5">
            <PageHeader title={r.name} description={[r.cuisine, r.address].filter(Boolean).join(' · ')} actions={<Rating value={r.rating} count={r.rating_count} />} />
          </div>
          {r.description && <p className="-mt-3 mb-4 max-w-2xl">{r.description}</p>}
          <p className="mb-6 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><Clock className="size-4" aria-hidden /> {r.delivery_minutes !== null ? `About ${r.delivery_minutes} min to you` : `${r.avg_prep_minutes} min to prepare`}</span>
            {r.distance_meters !== null && <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" aria-hidden /> {formatDistance(r.distance_meters)} away</span>}
          </p>
          {!r.open && <p role="status" className="mb-6 rounded-lg bg-pending-soft px-4 py-3 text-sm font-medium text-pending">Closed right now. You can look at the menu, but not order.</p>}
          <QueryView query={menu} loading={<div className="grid gap-4 lg:grid-cols-2"><LoadingCards count={4} className="h-36" /></div>}>
            {(items) => items.length === 0
              ? <EmptyState icon={UtensilsCrossed} title="No menu yet">This restaurant has not published any dishes.</EmptyState>
              : <div className="grid items-start gap-6 xl:grid-cols-[1fr_20rem]"><div className="min-w-0"><Menu items={items} restaurant={r} /></div><CartPanel /></div>}
          </QueryView>
          <CartBar />
        </>
      )}
    </QueryView>
  )
}

function Menu({ items, restaurant }: { items: MenuItem[]; restaurant: Restaurant }) {
  const categories = [...new Set(items.map((i) => i.category))]
  return (
    <>
      <nav aria-label="Menu categories" className="sticky top-28 z-10 -mx-4 mb-5 flex gap-2 overflow-x-auto bg-background/95 px-4 py-2 backdrop-blur md:top-15">
        {categories.map((c, i) => <a key={c} href={`#category-${i}`} className="shrink-0 rounded-full bg-card px-4 py-2 text-sm font-medium shadow-xs hover:bg-muted">{c}</a>)}
      </nav>
      {categories.map((c, i) => (
        <section key={c} id={`category-${i}`} className="mb-8 scroll-mt-44 md:scroll-mt-32">
          <h2 className="mb-3 text-lg font-bold">{c}</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {items.filter((item) => item.category === c).map((item) => (
              <DishCard key={item.id} item={item} action={<AddToCart item={item} restaurant={{ id: restaurant.id, name: restaurant.name }} disabled={!restaurant.open} />} />
            ))}
          </div>
        </section>
      ))}
    </>
  )
}

function CartBar() {
  const lines = useCartStore((s) => s.lines)
  if (!lines.length) return null
  const count = cartCount(lines)
  return (
    <div className="sticky bottom-20 z-20 md:bottom-5 xl:hidden">
      <Button asChild size="lg" className="w-full justify-between shadow-lg">
        <Link to="/customer/cart"><span className="inline-flex items-center gap-2"><ShoppingBag /> {count} {count === 1 ? 'item' : 'items'}</span><span>View cart · {formatMoney(cartTotal(lines))}</span></Link>
      </Button>
    </div>
  )
}
