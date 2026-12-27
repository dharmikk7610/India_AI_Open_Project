import { useQuery } from '@tanstack/react-query'
import { ChefHat, UtensilsCrossed } from 'lucide-react'
import { Link } from 'react-router-dom'
import { MetricStrip } from '@/components/common/MetricStrip'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { Pill } from '@/components/common/StatusBadge'
import { DispatchProgress } from '@/components/orders/DispatchProgress'
import { RestaurantOrderCard } from '@/components/orders/RestaurantOrderCard'
import { Button } from '@/components/ui/button'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { useOrders } from '@/hooks/useOrders'
import { restaurantApi } from '@/services/restaurants/restaurantApi'
import { useProfileId } from '@/stores/authStore'
import { formatMoney, shortId, startOfToday } from '@/utils/format'

export function RestaurantDashboard() {
  const id = useProfileId()
  const since = startOfToday()
  const restaurant = useQuery({ queryKey: ['restaurant', id], queryFn: () => restaurantApi.get(id) })
  const stats = useQuery({ queryKey: ['stats', id, since], queryFn: () => restaurantApi.stats(id, since), refetchInterval: LIVE_REFRESH_MS })
  const kitchen = useOrders({ status: ['PLACED', 'ACCEPTED'], size: 6 }, LIVE_REFRESH_MS)
  const ready = useOrders({ status: ['READY'], size: 5 }, LIVE_REFRESH_MS)
  return (
    <>
      <PageHeader title={restaurant.data?.name ?? 'Dashboard'} description="Today at a glance. Updates every few seconds."
        actions={restaurant.data && <Pill tone={restaurant.data.open ? 'success' : 'neutral'}>{restaurant.data.open ? 'Taking orders' : 'Closed'}</Pill>} />
      {restaurant.data?.menu_item_count === 0 && (
        <div className="mb-6"><EmptyState icon={UtensilsCrossed} title="Customers cannot order yet" action={<Button asChild><Link to="/restaurant/menu">Add your first dish</Link></Button>}>Your menu is empty.</EmptyState></div>
      )}
      <QueryView query={stats} loading={<div className="grid grid-cols-2 gap-4 lg:grid-cols-4"><LoadingCards count={7} /></div>}>
        {(s) => (
          <MetricStrip label="Today" metrics={[
            { label: "Today's orders", value: s.orders, hint: s.cancelled ? `${s.cancelled} cancelled` : 'None cancelled', to: '/restaurant/orders' },
            { label: 'Pending', value: s.pending, hint: 'Not accepted yet' },
            { label: 'Preparing', value: s.preparing, tone: s.preparing ? 'pending' : undefined, hint: 'In the kitchen' },
            { label: 'Ready', value: s.ready, hint: 'Waiting for pickup' },
            { label: 'On the way', value: s.out_for_delivery, hint: 'With a rider' },
            { label: 'Completed', value: s.completed, hint: 'Delivered today' },
            { label: 'Revenue', value: formatMoney(s.revenue), hint: 'Delivered orders' },
            { label: 'Average order', value: s.completed ? formatMoney(s.revenue / s.completed) : '–', hint: 'Delivered orders' },
          ]} />
        )}
      </QueryView>
      <div className="mt-8 grid items-start gap-8 xl:grid-cols-[1fr_22rem]">
        <section>
          <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">In the kitchen</h2><Button asChild variant="link" className="px-0"><Link to="/restaurant/orders">All orders</Link></Button></div>
          <QueryView query={kitchen} loading={<div className="grid gap-4 md:grid-cols-2"><LoadingCards count={2} className="h-48" /></div>}>
            {(data) => data.orders.length === 0
              ? <EmptyState icon={ChefHat} title="The kitchen is clear">New orders show up here on their own.</EmptyState>
              : <ul className="grid gap-4 md:grid-cols-2">{data.orders.map((o) => <li key={o.id}><RestaurantOrderCard order={o} /></li>)}</ul>}
          </QueryView>
        </section>
        <section>
          <h2 className="mb-3 text-lg font-bold">Waiting for pickup</h2>
          <QueryView query={ready} loading={<LoadingCards count={1} className="h-28" />}>
            {(data) => data.orders.length === 0 ? <p className="panel p-5 text-sm text-muted-foreground">Mark an order ready and the search for a rider starts at once.</p> : (
              <ul className="space-y-3">
                {data.orders.map((o) => (
                  <li key={o.id} className="panel p-4">
                    <Link to={`/restaurant/orders/${o.id}`} className="mb-3 flex justify-between gap-2 text-sm hover:underline"><b className="truncate">{o.customer_name}</b><span className="font-mono text-muted-foreground">{shortId(o.id)}</span></Link>
                    <DispatchProgress order={o} />
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </section>
      </div>
    </>
  )
}
