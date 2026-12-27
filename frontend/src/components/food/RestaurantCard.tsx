import { Clock, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { FoodImage } from '@/components/common/FoodImage'
import { Rating } from '@/components/common/Rating'
import type { Restaurant } from '@/types/api'
import { formatDistance } from '@/utils/format'

export function RestaurantCard({ restaurant: r, showDistance }: { restaurant: Restaurant; showDistance: boolean }) {
  return (
    <Link to={`/customer/restaurants/${r.id}`}
      className="group overflow-hidden panel transition-shadow hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
      <div className="relative">
        <FoodImage src={r.image_url} name={r.cuisine || r.name} className="h-36 w-full" />
        {!r.open && <span className="absolute inset-0 grid place-items-center bg-black/55 font-semibold text-white">Closed right now</span>}
      </div>
      <div className="space-y-1.5 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="truncate font-semibold group-hover:text-primary">{r.name}</h3>
          <span className="shrink-0"><Rating value={r.rating} count={r.rating_count} /></span>
        </div>
        <p className="truncate text-sm text-muted-foreground">{r.cuisine || 'Restaurant'}</p>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Clock className="size-3.5" aria-hidden />
            {showDistance && r.delivery_minutes !== null ? `About ${r.delivery_minutes} min` : `${r.avg_prep_minutes} min to prepare`}</span>
          {showDistance && r.distance_meters !== null && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden /> {formatDistance(r.distance_meters)}</span>}
        </p>
      </div>
    </Link>
  )
}
