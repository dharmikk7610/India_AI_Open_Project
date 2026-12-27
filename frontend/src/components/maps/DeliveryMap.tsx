import { Marker, Polyline, Popup } from 'react-leaflet'
import type { LatLng } from '@/types/geo'
import { BaseMap, FitTo } from './BaseMap'
import { pin, PIN_COLORS } from './icons'

/** Restaurant, destination and, when known, the rider. */
export function DeliveryMap({ restaurant, destination, rider, pickedUp, className }: {
  restaurant: LatLng & { name: string }
  destination: LatLng & { label: string }
  rider: LatLng | null
  /** After pickup the restaurant no longer lies on the rider's way. */
  pickedUp: boolean
  className?: string
}) {
  const path = rider ? (pickedUp ? [rider, destination] : [rider, restaurant, destination]) : [restaurant, destination]
  return (
    <div className={className}>
      <BaseMap center={restaurant} label="Delivery map" className="h-full">
        <FitTo points={rider ? [restaurant, destination, rider] : [restaurant, destination]} fitKey={rider ? `rider-${pickedUp}` : 'no-rider'} />
        <Polyline positions={path} pathOptions={{ color: PIN_COLORS.brand, weight: 3, dashArray: '6 8', opacity: 0.8 }} />
        <Marker position={restaurant} icon={pin('store', 'dark')} title={restaurant.name} alt={`Restaurant: ${restaurant.name}`}>
          <Popup>{restaurant.name}</Popup>
        </Marker>
        <Marker position={destination} icon={pin('home', 'success')} title={destination.label} alt="Delivery address">
          <Popup>{destination.label}</Popup>
        </Marker>
        {rider && (
          <Marker position={rider} icon={pin('bike', 'brand', { moving: true, size: 42 })} zIndexOffset={1000} title="Rider" alt="Rider">
            <Popup>Rider</Popup>
          </Marker>
        )}
      </BaseMap>
      <p className="mt-1.5 text-xs text-muted-foreground">The dashed line is the direct connection, not the road route.</p>
    </div>
  )
}
