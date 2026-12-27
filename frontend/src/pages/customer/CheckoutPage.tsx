import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, MapPin, PartyPopper } from 'lucide-react'
import { useRef } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { LoadingCards, QueryView } from '@/components/common/States'
import { Steps } from '@/components/common/Steps'
import { PriceSummary } from '@/components/food/PriceSummary'
import { DeliveryLocationDialog } from '@/components/layout/DeliveryLocationDialog'
import { OrderItems } from '@/components/orders/OrderItems'
import { PaymentPanel } from '@/components/orders/PaymentPanel'
import { Button } from '@/components/ui/button'
import { useLiveCart } from '@/hooks/useLiveCart'
import { useOrder } from '@/hooks/useOrders'
import { ApiError, errorMessage } from '@/services/api/errors'
import { orderApi } from '@/services/orders/orderApi'
import { useCartStore } from '@/stores/cartStore'
import { usePreferencesStore } from '@/stores/preferencesStore'
import { formatMoney, shortId } from '@/utils/format'

const STEPS = ['Cart', 'Delivery', 'Payment']

/** Step one places the order; step two (?order=…) pays for it and survives a reload. */
export function CheckoutPage() {
  const orderId = useSearchParams()[0].get('order')
  return orderId ? <PayStep orderId={orderId} /> : <PlaceStep />
}

function PlaceStep() {
  const cart = useLiveCart()
  const { checkoutKey, clear } = useCartStore()
  const delivery = usePreferencesStore((s) => s.delivery)
  const client = useQueryClient()
  const navigate = useNavigate()
  const placed = useRef(false) // emptying the cart after the order must not send the customer back to it
  const place = useMutation({
    mutationFn: () => orderApi.create({
      restaurant_id: cart.restaurant!.id,
      items: cart.lines.map((l) => ({ menu_item_id: l.item.id, quantity: l.quantity })),
      delivery_lat: delivery!.lat,
      delivery_lng: delivery!.lng,
      delivery_address: delivery!.address,
    }, checkoutKey),
    meta: { silent: true },
    onSuccess: (order) => {
      placed.current = true
      client.setQueryData(['order', order.id], order)
      void client.invalidateQueries({ queryKey: ['orders'] })
      navigate(`/customer/checkout?order=${order.id}`, { replace: true })
      clear()
    },
    onError: () => void cart.recheck(), // a refusal usually means the menu has changed
  })
  if (!cart.restaurant && !placed.current) return <Navigate to="/customer/cart" replace />
  const alreadyOrdered = place.error instanceof ApiError && place.error.code === 'IDEMPOTENCY_KEY_REUSED'
  return (
    <>
      <Steps steps={STEPS} current={1} />
      <PageHeader title="Checkout" description={`From ${cart.restaurant?.name ?? ''}`} />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <section className="panel p-5">
            <h2 className="mb-3 font-semibold">Deliver to</h2>
            <div className="flex flex-wrap items-center gap-3">
              <MapPin className="size-5 text-brand" aria-hidden />
              <p className="min-w-40 flex-1">{delivery?.address ?? 'No delivery address yet'}</p>
              <DeliveryLocationDialog><Button variant={delivery ? 'outline' : 'default'} size="sm">{delivery ? 'Change' : 'Add address'}</Button></DeliveryLocationDialog>
            </div>
          </section>
          <section className="panel p-5">
            <h2 className="mb-3 font-semibold">Your order</h2>
            <ul className="space-y-2 text-sm">
              {cart.lines.map((l) => (
                <li key={l.item.id} className="flex justify-between gap-3"><span><b>{l.quantity} ×</b> {l.item.name}</span><span>{formatMoney(l.item.price * l.quantity)}</span></li>
              ))}
            </ul>
            <Button asChild variant="link" className="mt-2 px-0"><Link to="/customer/cart">Edit cart</Link></Button>
          </section>
        </div>
        <section aria-label="Price" className="space-y-4 panel p-5">
          <PriceSummary total={cart.total} />
          {(cart.closed || cart.blocked) && <p role="alert" className="text-sm text-destructive">{cart.closed ? 'The restaurant is closed right now.' : 'Some dishes are no longer available. Edit your cart.'}</p>}
          {place.error && (
            <p role="alert" className="text-sm text-destructive">
              {alreadyOrdered ? <>This cart was already ordered. <Link to="/customer/orders" className="underline">See your orders</Link></> : errorMessage(place.error)}
            </p>
          )}
          <Button size="lg" className="w-full" disabled={!delivery || !cart.checked || cart.closed || cart.blocked || place.isPending} onClick={() => place.mutate()}>
            {place.isPending ? 'Placing order…' : 'Place order and pay'}
          </Button>
          {!delivery && <p className="text-center text-xs text-muted-foreground">Add a delivery address first.</p>}
        </section>
      </div>
    </>
  )
}

function PayStep({ orderId }: { orderId: string }) {
  const order = useOrder(orderId, 2_000)
  return (
    <div className="mx-auto max-w-xl">
      <Steps steps={STEPS} current={order.data?.payment_status === 'SUCCEEDED' ? 3 : 2} />
      <PageHeader title="Payment" description={`Order ${shortId(orderId)}`} />
      <QueryView query={order} loading={<div className="grid gap-4"><LoadingCards count={2} className="h-40" /></div>}>
        {(o) => (
          <div className="space-y-4">
            {o.payment_status === 'SUCCEEDED' && (
              <section className="rounded-xl border border-success/30 bg-success-soft p-5 text-center">
                <PartyPopper className="mx-auto size-8 text-success" aria-hidden />
                <h2 className="mt-2 text-lg font-bold">Payment confirmed</h2>
                <p className="mb-4 text-sm">{o.restaurant_name} has your order.</p>
                <Button asChild size="lg"><Link to={`/customer/orders/${o.id}/track`}>Track your order <ArrowRight /></Link></Button>
              </section>
            )}
            <PaymentPanel order={o} />
            <section className="panel p-5"><h2 className="mb-3 font-semibold">{o.restaurant_name}</h2><OrderItems order={o} /></section>
            <Button asChild variant="link" className="px-0"><Link to={`/customer/orders/${o.id}`}>Order details</Link></Button>
          </div>
        )}
      </QueryView>
    </div>
  )
}
