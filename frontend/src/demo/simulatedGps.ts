import type { LatLng } from '@/types/geo'
import { distanceMeters } from '@/utils/geo'

/** Much faster than a real rider, so that a demo delivery takes about a minute. */
export const DEMO_SPEED_MPS = 50

/** Moves in a straight line towards the target and stops there. */
export function stepTowards(from: LatLng, target: LatLng | null, meters: number): LatLng {
  if (!target) return from
  const total = distanceMeters(from, target)
  if (total <= meters) return target
  const share = meters / total
  return { lat: from.lat + (target.lat - from.lat) * share, lng: from.lng + (target.lng - from.lng) * share }
}
