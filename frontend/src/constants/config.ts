import { apiOrigin } from '@/utils/apiOrigin'

/** Empty means same origin, which is the recommended setup: no CORS and no extra configuration. */
export const API_BASE_URL = apiOrigin(import.meta.env.VITE_API_BASE_URL)

/** Adds clearly labelled demo helpers on top of the real API. See src/demo. */
export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true'

export const LOCATION_PING_MS = 5_000
export const OFFER_POLL_MS = 2_000
export const LIVE_REFRESH_MS = 5_000
/** Where maps open before any real position is known. */
export const DEFAULT_CENTER = { lat: 23.0225, lng: 72.5714 }
