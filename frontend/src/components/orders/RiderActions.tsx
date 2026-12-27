import { Navigation, PackageCheck, PackageOpen } from 'lucide-react'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { useSetOrderStatus } from '@/hooks/useOrders'
import type { Order, OrderListItem } from '@/types/api'
import { directionsUrl } from '@/utils/geo'

/** Navigation to the next stop, and the one step the rider can confirm now. */
export function RiderActions({ order: o }: { order: Order | OrderListItem }) {
  const setStatus = useSetOrderStatus()
  if (o.status !== 'READY' && o.status !== 'PICKED_UP') return null
  const collected = o.status === 'PICKED_UP'
  const target = collected ? { lat: o.delivery_lat, lng: o.delivery_lng } : { lat: o.restaurant_lat, lng: o.restaurant_lng }
  return (
    <div className="grid gap-2 sm:flex">
      <Button asChild variant="outline" size="lg">
        <a href={directionsUrl(target)} target="_blank" rel="noreferrer"><Navigation /> Navigate to {collected ? 'customer' : 'restaurant'}</a>
      </Button>
      <ConfirmDialog title={collected ? 'Handed over to the customer?' : 'Do you have the food?'}
        description={collected ? 'This completes the delivery and cannot be undone.' : `Collect all items from ${o.restaurant_name} first.`}
        confirm={collected ? 'Yes, delivered' : 'Yes, picked up'} cancel="Not yet"
        onConfirm={() => setStatus.mutate({ id: o.id, status: collected ? 'DELIVERED' : 'PICKED_UP' })}
        trigger={<Button size="lg" disabled={setStatus.isPending}>{collected ? <><PackageCheck /> Mark delivered</> : <><PackageOpen /> Confirm pickup</>}</Button>} />
    </div>
  )
}
