import { ShoppingBag, Trash2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { PageHeader } from '@/components/common/PageHeader'
import { QuantityStepper } from '@/components/common/QuantityStepper'
import { EmptyState, ErrorState } from '@/components/common/States'
import { PriceSummary } from '@/components/food/PriceSummary'
import { VegMark } from '@/components/food/DishCard'
import { Button } from '@/components/ui/button'
import { useLiveCart } from '@/hooks/useLiveCart'
import { useCartStore } from '@/stores/cartStore'
import { formatMoney } from '@/utils/format'

export function CartPage() {
  const cart = useLiveCart()
  const { setQuantity, clear } = useCartStore()
  const navigate = useNavigate()
  if (!cart.restaurant) {
    return (
      <>
        <PageHeader title="Your cart" />
        <EmptyState icon={ShoppingBag} title="Your cart is empty" action={<Button asChild><Link to="/customer/restaurants">Find something to eat</Link></Button>} />
      </>
    )
  }
  return (
    <>
      <PageHeader title="Your cart" description={<>From <Link className="font-medium text-foreground hover:underline" to={`/customer/restaurants/${cart.restaurant.id}`}>{cart.restaurant.name}</Link></>}
        actions={<ConfirmDialog destructive title="Empty your cart?" description="All dishes are removed." confirm="Empty cart" onConfirm={clear} trigger={<Button variant="ghost" size="sm"><Trash2 /> Empty cart</Button>} />} />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <ul className="divide-y panel">
          {cart.lines.map(({ item, quantity, unavailable }) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
              <div className="min-w-40 flex-1">
                <p className="flex items-center gap-2 font-medium"><VegMark vegetarian={item.vegetarian} /> {item.name}</p>
                <p className="text-sm text-muted-foreground">{formatMoney(item.price)} each</p>
                {unavailable && <p className="text-sm font-medium text-destructive">No longer available</p>}
              </div>
              {unavailable ? <Button size="sm" variant="outline" onClick={() => setQuantity(item.id, 0)}>Remove</Button> : (
                <>
                  <QuantityStepper name={item.name} quantity={quantity} onChange={(n) => setQuantity(item.id, n)} />
                  <span className="w-24 text-right font-semibold">{formatMoney(item.price * quantity)}</span>
                </>
              )}
            </li>
          ))}
        </ul>
        <section aria-label="Price" className="space-y-4 panel p-5">
          <PriceSummary total={cart.total} />
          {cart.closed && <p role="alert" className="text-sm text-destructive">{cart.restaurant.name} is closed right now.</p>}
          {cart.blocked && <p role="alert" className="text-sm text-destructive">Remove the unavailable dishes to continue.</p>}
          {cart.error && <ErrorState error={cart.error} onRetry={() => void cart.recheck()} />}
          <Button size="lg" className="w-full" disabled={!cart.checked || cart.closed || cart.blocked} onClick={() => navigate('/customer/checkout')}>Go to checkout</Button>
        </section>
      </div>
    </>
  )
}
