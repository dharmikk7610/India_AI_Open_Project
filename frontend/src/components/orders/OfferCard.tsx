import { useQueryClient } from '@tanstack/react-query'
import { Bike, Home, Store } from 'lucide-react'
import { memo, useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DeliveryMap } from '@/components/maps/DeliveryMap'
import { Progress } from '@/components/ui/progress'
import { useRiderDuty } from '@/hooks/riderDuty'
import { useNow } from '@/hooks/useNow'
import { useAnswerOffer, type LiveOffer } from '@/hooks/useOffers'
import { formatDistance, shortId } from '@/utils/format'
import { distanceMeters } from '@/utils/geo'

const OFFER_SECONDS = 30

/** The countdown is a courtesy. Whether an offer is still open is decided by the backend. */
export function OfferCard({ offer: o }: { offer: LiveOffer }) {
  const now = useNow(250)
  const client = useQueryClient()
  const answer = useAnswerOffer()
  // Polling recomputes the deadline; keep the earliest so the clock never jumps up.
  const deadline = useRef(o.deadline)
  deadline.current = Math.min(deadline.current, o.deadline)
  const left = Math.max(0, Math.ceil((deadline.current - now) / 1000))
  const expired = left === 0
  const answered = answer.isPending || answer.isSuccess
  const stillOpen = useRef(true)
  stillOpen.current = !answered
  useEffect(() => {
    if (!expired || !stillOpen.current) return
    toast.warning(`The offer from ${o.restaurant_name} has expired`)
    void client.invalidateQueries({ queryKey: ['rider', 'offers'] })
  }, [expired, o.restaurant_name, client])

  return (
    <li className="rounded-xl border-2 border-brand/40 bg-card p-5">
      <div className="mb-1 flex items-center justify-between"><div><h2 className="text-lg font-bold">{o.restaurant_name}</h2><p className="font-mono text-xs text-muted-foreground">Order {shortId(o.order_id)}</p></div>
        <span role="timer" aria-label={`${left} seconds left`} className="text-2xl font-extrabold text-primary">{left}s</span></div>
      <Progress value={Math.min(100, (left / OFFER_SECONDS) * 100)} aria-label="Time left to answer" className="mb-4 h-1.5" />
      <OfferMap offer={o} />
      <ul className="space-y-2.5 text-sm">
        <li className="flex items-start gap-2"><Bike className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />{o.distance_meters !== null ? `${formatDistance(o.distance_meters)} from you to the restaurant` : 'Distance to the restaurant is not known'}</li>
        <li className="flex items-start gap-2"><Store className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />{o.restaurant_address || `${o.restaurant_lat.toFixed(5)}, ${o.restaurant_lng.toFixed(5)}`}</li>
        <li className="flex items-start gap-2"><Home className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span>{o.delivery_address ?? `${o.delivery_lat.toFixed(5)}, ${o.delivery_lng.toFixed(5)}`} <span className="text-muted-foreground">
            ({formatDistance(distanceMeters({ lat: o.restaurant_lat, lng: o.restaurant_lng }, { lat: o.delivery_lat, lng: o.delivery_lng }))} direct from the restaurant)</span></span></li>
      </ul>
      {o.items && <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-sm">{o.items}</p>}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button size="lg" variant="outline" disabled={expired || answered} onClick={() => answer.mutate({ offer: o, accept: false })}>Reject</Button>
        <Button size="lg" disabled={expired || answered} onClick={() => answer.mutate({ offer: o, accept: true })}>{expired ? 'Expired' : answer.isPending ? 'Sending…' : 'Accept'}</Button>
      </div>
    </li>
  )
}

/** Separate from the card, so the countdown does not redraw the map four times a second. */
const OfferMap = memo(function OfferMap({ offer: o }: { offer: LiveOffer }) {
  const { position } = useRiderDuty()
  return (
    <DeliveryMap className="mb-4 h-44 pb-5" rider={position} pickedUp={false} restaurant={{ lat: o.restaurant_lat, lng: o.restaurant_lng, name: o.restaurant_name }}
      destination={{ lat: o.delivery_lat, lng: o.delivery_lng, label: o.delivery_address ?? 'Delivery address' }} />
  )
}, (a, b) => a.offer.offer_id === b.offer.offer_id)
