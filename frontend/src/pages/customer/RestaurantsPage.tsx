import { useInfiniteQuery } from '@tanstack/react-query'
import { SearchX } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { RestaurantCard } from '@/components/food/RestaurantCard'
import { Button } from '@/components/ui/button'
import { DEFAULT_CENTER } from '@/constants/config'
import { restaurantApi } from '@/services/restaurants/restaurantApi'
import { usePreferencesStore } from '@/stores/preferencesStore'

const PAGE_SIZE = 50 // fixed by the API

export function RestaurantsPage() {
  const q = useSearchParams()[0].get('q') ?? ''
  const delivery = usePreferencesStore((s) => s.delivery)
  const near = { lat: delivery?.lat ?? DEFAULT_CENTER.lat, lng: delivery?.lng ?? DEFAULT_CENTER.lng }
  const restaurants = useInfiniteQuery({
    queryKey: ['restaurants', 'all', q, near],
    queryFn: ({ pageParam, signal }) => restaurantApi.search(q, near, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === PAGE_SIZE ? pages.length : undefined),
  })
  return (
    <>
      <PageHeader title={q ? `Results for “${q}”` : 'Restaurants'}
        description={delivery ? 'Closest first' : 'Set a delivery location to see distances and delivery times'}
        actions={q && <Button asChild variant="outline" size="sm"><Link to="/customer/restaurants">Clear search</Link></Button>} />
      <QueryView query={restaurants} loading={<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><LoadingCards count={6} className="h-60" /></div>}>
        {({ pages }) => pages[0].length === 0
          ? <EmptyState icon={SearchX} title="Nothing found">{q ? 'Try a dish, a cuisine or part of a restaurant name.' : 'No restaurant has registered yet.'}</EmptyState>
          : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {pages.flat().map((r) => <RestaurantCard key={r.id} restaurant={r} showDistance={!!delivery} />)}
              </div>
              {restaurants.hasNextPage && (
                <div className="mt-6 text-center"><Button variant="outline" disabled={restaurants.isFetchingNextPage} onClick={() => void restaurants.fetchNextPage()}>
                  {restaurants.isFetchingNextPage ? 'Loading…' : 'Show more'}</Button></div>
              )}
            </>
          )}
      </QueryView>
    </>
  )
}
