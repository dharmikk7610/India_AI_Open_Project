import type { LatLng } from '@/types/geo'

export function distanceMeters(a: LatLng, b: LatLng) {
  const rad = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** The points in and around the busiest area, so that a few far-away ones cannot zoom a map out to the whole world. */
export function mainCluster(points: LatLng[], radiusMeters = 30_000): LatLng[] {
  const areas = new Map<string, LatLng[]>()
  for (const p of points) {
    const key = `${Math.round(p.lat * 4)}|${Math.round(p.lng * 4)}` // cells of a quarter degree, about 25 km
    areas.set(key, [...(areas.get(key) ?? []), p])
  }
  const [busiest] = [...areas.values()].sort((x, y) => y.length - x.length)
  return busiest ? points.filter((p) => distanceMeters(p, busiest[0]) <= radiusMeters) : []
}

export const directionsUrl = (to: LatLng) =>
  `https://www.google.com/maps/dir/?api=1&destination=${to.lat},${to.lng}&travelmode=driving`
