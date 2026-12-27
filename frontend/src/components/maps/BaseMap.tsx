import 'leaflet/dist/leaflet.css'
import { useEffect, type ReactNode } from 'react'
import { MapContainer, TileLayer, useMap } from 'react-leaflet'
import { cn } from '@/lib/utils'
import type { LatLng } from '@/types/geo'

export function BaseMap({ center, zoom = 14, label, className, children }: {
  center: LatLng
  zoom?: number
  label: string
  className?: string
  children?: ReactNode
}) {
  return (
    <section aria-label={label} className={cn('isolate overflow-hidden rounded-xl', className)}>
      <MapContainer center={center} zoom={zoom} className="size-full" scrollWheelZoom>
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' />
        <KeepSized />
        {children}
      </MapContainer>
    </section>
  )
}

/** Leaflet only notices window resizes, not layout changes around it. */
function KeepSized() {
  const map = useMap()
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(map.getContainer())
    return () => {
      observer.disconnect()
      // Leaflet 1.9 finishes a running zoom on a timer, even after the map is gone, and then throws.
      ;(map as unknown as { _animatingZoom: boolean })._animatingZoom = false
    }
  }, [map])
  return null
}

/** `left` is the width covered by something floating over the map. Frames the points when `fitKey` changes, and otherwise leaves the user's own view alone. */
export function FitTo({ points, fitKey, left = 48 }: { points: LatLng[]; fitKey: string; left?: number }) {
  const map = useMap()
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 15)
    else if (points.length > 1) {
      const y = Math.min(48, map.getSize().y * 0.18) // a small map has no room for wide margins
      map.fitBounds(points.map((p) => [p.lat, p.lng] as [number, number]), { paddingTopLeft: [left, y], paddingBottomRight: [48, y], maxZoom: 16 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key says when the points are worth reframing
  }, [fitKey, map])
  return null
}
