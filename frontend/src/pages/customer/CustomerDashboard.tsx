import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Bike, MapPin, Store, UtensilsCrossed } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { FoodImage } from '@/components/common/FoodImage'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { OrderBadge } from '@/components/common/StatusBadge'
import { AddToCart } from '@/components/food/AddToCart'
import { DishCard } from '@/components/food/DishCard'
import { RestaurantCard } from '@/components/food/RestaurantCard'
import { DeliveryLocationDialog } from '@/components/layout/DeliveryLocationDialog'
import { Button } from '@/components/ui/button'
import { DEFAULT_CENTER } from '@/constants/config'
import { useOrders } from '@/hooks/useOrders'
import { authApi } from '@/services/auth/authApi'
import { restaurantApi } from '@/services/restaurants/restaurantApi'
import { usePreferencesStore } from '@/stores/preferencesStore'

export function CustomerDashboard() {
  useEffect(() => { document.title = 'Home · Tomato' }, [])
  const delivery = usePreferencesStore((s) => s.delivery)
  const near = { lat: delivery?.lat ?? DEFAULT_CENTER.lat, lng: delivery?.lng ?? DEFAULT_CENTER.lng }
  const me = useQuery({ queryKey: ['me'], queryFn: authApi.me, staleTime: 60_000 })
  const restaurants = useQuery({ queryKey: ['restaurants', '', near, 0], queryFn: () => restaurantApi.search('', near) })
  const dishes = useQuery({ queryKey: ['popular-dishes'], queryFn: restaurantApi.popularDishes })
  const active = useOrders({ status: ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP'], size: 3 }, 10_000)
  const cuisines = [...new Set(restaurants.data?.map((r) => r.cuisine).filter(Boolean))].slice(0, 8)

  return (
    <div className="space-y-10">
      <div className="space-y-5">
        <section className="panel flex flex-col gap-6 p-6 md:p-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-md">
            <h1 className="text-3xl font-bold">{me.data ? `Hungry, ${me.data.name.split(' ')[0]}?` : 'Hungry?'}</h1>
            <p className="mt-2 text-muted-foreground">{delivery ? 'These kitchens are close to you. Order, then follow your rider on the map.' : 'Tell us where you are to see who is close and how long it takes.'}</p>
            <div className="mt-5"><DeliveryLocationDialog><Button size="lg" variant={delivery ? 'outline' : 'default'} className="max-w-full"><MapPin /> <span className="truncate">{delivery?.address ?? 'Set delivery location'}</span></Button></DeliveryLocationDialog></div>
          </div>
          {cuisines.length > 0 && (
            <nav aria-label="Food categories" className="-mx-6 flex gap-3 overflow-x-auto px-6 md:-mx-8 md:px-8 lg:mx-0 lg:max-w-xl lg:flex-wrap lg:justify-end lg:px-0">
              {cuisines.map((c) => (
                <Link key={c} to={`/customer/restaurants?q=${encodeURIComponent(c)}`} className="group w-24 shrink-0 rounded-xl text-center text-xs font-medium focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
                  <FoodImage src={null} name={c} className="h-20 w-full rounded-xl transition-transform group-hover:-translate-y-0.5" /><span className="mt-1.5 block truncate">{c}</span>
                </Link>
              ))}
            </nav>
          )}
        </section>
        {!!active.data?.orders.length && (
          <ul className="grid gap-3 md:grid-cols-3" aria-label="Orders in progress">
            {active.data.orders.map((o) => (
              <li key={o.id}>
                <Link to={o.status === 'PLACED' ? `/customer/orders/${o.id}` : `/customer/orders/${o.id}/track`}
                  className="flex items-center gap-3 rounded-xl border border-brand/30 bg-brand-soft p-4 hover:border-brand">
                  <Bike className="size-5 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1"><b className="block truncate text-sm">{o.restaurant_name}</b><span className="block truncate text-xs text-muted-foreground">{o.items}</span></span>
                  <OrderBadge status={o.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Section title={delivery ? 'Restaurants near you' : 'Restaurants'} link="/customer/restaurants">
        <QueryView query={restaurants} loading={<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><LoadingCards className="h-60" /></div>}>
          {(list) => list.length === 0
            ? <EmptyState icon={Store} title="No restaurants yet">Restaurants appear here as soon as they register.</EmptyState>
            : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.slice(0, 6).map((r) => <RestaurantCard key={r.id} restaurant={r} showDistance={!!delivery} />)}</div>}
        </QueryView>
      </Section>

      <Section title="Popular dishes">
        <QueryView query={dishes} loading={<div className="grid gap-4 lg:grid-cols-2"><LoadingCards count={2} className="h-36" /></div>}>
          {(list) => list.length === 0
            ? <EmptyState icon={UtensilsCrossed} title="No dishes yet">Dishes appear here once restaurants publish a menu.</EmptyState>
            : (
              <div className="grid gap-4 lg:grid-cols-2">
                {list.map(({ item, restaurant_name }) => (
                  <DishCard key={item.id} item={item} note={<Link to={`/customer/restaurants/${item.restaurant_id}`} className="hover:underline">{restaurant_name}</Link>}
                    action={<AddToCart item={item} restaurant={{ id: item.restaurant_id, name: restaurant_name }} />} />
                ))}
              </div>
            )}
        </QueryView>
      </Section>
    </div>
  )
}

function Section({ title, link, children }: { title: string; link?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-bold">{title}</h2>
        {link && <Link to={link} className="-my-2 inline-flex items-center gap-1 py-2 text-sm font-semibold text-primary hover:underline">See all <ArrowRight className="size-4" aria-hidden /></Link>}
      </div>
      {children}
    </section>
  )
}
