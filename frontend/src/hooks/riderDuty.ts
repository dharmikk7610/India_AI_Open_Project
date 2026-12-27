import { createContext, useContext } from 'react'
import type { LatLng } from '@/types/geo'

export interface RiderDuty {
  onDuty: boolean
  switching: boolean
  setOnDuty: (on: boolean) => void
  position: LatLng | null
  /** When the server last confirmed a position. */
  lastSentAt: number | null
  /** Why positions are not reaching the server, in words for the rider. */
  problem: string | null
  simulated: boolean
}

export const RiderDutyContext = createContext<RiderDuty | null>(null)

export function useRiderDuty() {
  const duty = useContext(RiderDutyContext)
  if (!duty) throw new Error('useRiderDuty needs RiderDutyProvider')
  return duty
}
