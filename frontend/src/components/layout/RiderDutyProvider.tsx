import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { DEFAULT_CENTER, DEMO_MODE, LOCATION_PING_MS } from '@/constants/config'
import { DEMO_SPEED_MPS, stepTowards } from '@/demo/simulatedGps'
import { RiderDutyContext } from '@/hooks/riderDuty'
import { useOffers } from '@/hooks/useOffers'
import { useOrders } from '@/hooks/useOrders'
import { errorMessage } from '@/services/api/errors'
import { riderApi } from '@/services/riders/riderApi'
import { useProfileId } from '@/stores/authStore'
import type { LocationPing, OrderStatus } from '@/types/api'
import type { LatLng } from '@/types/geo'
import { startOfToday } from '@/utils/format'
import { toPing } from '@/utils/gps'

const STORAGE = 'tomato-on-duty'
export const ACTIVE: OrderStatus[] = ['READY', 'PICKED_UP']

/** Lives above all rider pages, so positions and offer alerts continue while the rider moves between them. */
export function RiderDutyProvider({ children }: { children: ReactNode }) {
  const riderId = useProfileId()
  const client = useQueryClient()
  const [onDuty, setDuty] = useState(() => sessionStorage.getItem(STORAGE) === riderId)
  const [position, setPosition] = useState<LatLng | null>(null)
  const [lastSentAt, setLastSentAt] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const latest = useRef<LocationPing | null>(null)

  function applyDuty(on: boolean) {
    if (on) sessionStorage.setItem(STORAGE, riderId)
    else sessionStorage.removeItem(STORAGE)
    setProblem(null)
    setDuty(on)
  }

  const toggle = useMutation({
    mutationFn: (on: boolean) => riderApi.setOnBreak(riderId, !on),
    onSuccess: (_r, on) => {
      applyDuty(on)
      toast.success(on ? 'You are on duty' : 'You are off duty')
      void client.invalidateQueries({ queryKey: ['rider'] })
    },
  })

  // The demo rider heads for whatever comes next; a real rider's position only ever comes from the device.
  const active = useOrders({ status: ACTIVE }, onDuty ? 5_000 : false)
  const next = active.data?.orders.toSorted((a, b) => a.created_at.localeCompare(b.created_at))
  const job = next?.find((o) => o.status === 'PICKED_UP') ?? next?.[0]
  const target = useRef<LatLng | null>(null)
  target.current = !job ? null : job.status === 'PICKED_UP'
    ? { lat: job.delivery_lat, lng: job.delivery_lng } : { lat: job.restaurant_lat, lng: job.restaurant_lng }

  useEffect(() => {
    if (!onDuty) return
    let stopped = false
    let watch: number | undefined

    function found(p: LocationPing) {
      latest.current = p
      setPosition({ lat: p.lat, lng: p.lng })
      setProblem(null)
    }

    async function send() {
      if (!latest.current) return
      try {
        await riderApi.ping(riderId, latest.current)
        if (!stopped) {
          setLastSentAt(Date.now())
          setProblem(null)
        }
      } catch (e) {
        if (!stopped) setProblem(`Your location did not reach the server. ${errorMessage(e)}`)
      }
    }

    if (DEMO_MODE) {
      void riderApi.get(riderId, startOfToday()).then((r) => {
        if (stopped) return
        found(r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : DEFAULT_CENTER)
        void send()
      }).catch((e: unknown) => setProblem(errorMessage(e)))
    } else if (!('geolocation' in navigator)) {
      setProblem('This browser cannot share its location, so you cannot receive offers.')
    } else {
      let first = true
      watch = navigator.geolocation.watchPosition(({ coords }) => {
        const ping = toPing(coords)
        if (!ping) {
          latest.current = null
          return setProblem('Your device reported an impossible position, so it was not sent.')
        }
        found(ping)
        if (first) {
          first = false
          void send()
        }
      }, (e) => {
        // Never keep sending an old position as if it were current.
        latest.current = null
        setProblem(e.code === e.PERMISSION_DENIED
          ? 'Location access is blocked. Allow it for this site in your browser settings to receive offers.'
          : 'No GPS signal right now. You go offline after 60 seconds without one.')
      }, { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 })
    }

    const timer = setInterval(() => {
      if (DEMO_MODE && latest.current) found(stepTowards(latest.current, target.current, (DEMO_SPEED_MPS * LOCATION_PING_MS) / 1000))
      void send()
    }, LOCATION_PING_MS)
    return () => {
      stopped = true
      clearInterval(timer)
      if (watch !== undefined) navigator.geolocation.clearWatch(watch)
      latest.current = null
      setPosition(null)
      setLastSentAt(null)
    }
  }, [onDuty, riderId])

  // Announce each offer once, whatever page is open.
  const offers = useOffers(onDuty)
  const announced = useRef(new Set<string>())
  useEffect(() => {
    for (const o of offers.data ?? []) {
      if (announced.current.has(o.offer_id)) continue
      announced.current.add(o.offer_id)
      toast(`New delivery offer from ${o.restaurant_name}`, { description: 'Answer it under Offers.', duration: 8_000 })
      navigator.vibrate?.(200)
    }
  }, [offers.data])

  return (
    <RiderDutyContext value={{ onDuty, switching: toggle.isPending, setOnDuty: toggle.mutate, position, lastSentAt, problem, simulated: DEMO_MODE }}>
      {children}
    </RiderDutyContext>
  )
}
