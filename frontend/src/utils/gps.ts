import type { LocationPing } from '@/types/api'

/** A browser position as the API expects it, or null when the device reports something that cannot be a real place. */
export function toPing({ latitude: lat, longitude: lng, heading, speed }: Pick<GeolocationCoordinates, 'latitude' | 'longitude' | 'heading' | 'speed'>): LocationPing | null {
  const valid = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)
  if (!valid) return null
  return {
    lat,
    lng,
    // Browsers report m/s, the API takes km/h; both values are null or NaN when standing still.
    ...(heading !== null && Number.isFinite(heading) && { heading }),
    ...(speed !== null && Number.isFinite(speed) && { speed: Math.min(300, speed * 3.6) }),
  }
}
