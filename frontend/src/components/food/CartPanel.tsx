import { ShoppingBag } from 'lucide-react'
import { Link } from 'react-router-dom'
import { QuantityStepper } from '@/components/common/QuantityStepper'
import { Button } from '@/components/ui/button'
import { cartTotal, useCartStore } from '@/stores/cartStore'
import { formatMoney } from '@/utils/format'

/** The cart next to the menu on wide screens. */
export function CartPanel() {
  const { lines, restaurant, setQuantity } = useCartStore()
  return (
    <aside aria-label="Your cart" className="panel sticky top-24 hidden max-h-[calc(100dvh-8rem)] flex-col p-5 xl:flex">
      <h2 className="font-semibold">Your cart</h2>
      {!restaurant ? (
        <p className="py-8 text-center text-sm text-muted-foreground"><ShoppingBag className="mx-auto mb-2 size-7" aria-hidden /> Add a dish to get started.</p>
      ) : (
        <>
          <p className="mb-3 truncate text-xs text-muted-foreground">From {restaurant.name}</p>
          <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto">
            {lines.map(({ item, quantity }) => (
              <li key={item.id} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{item.name}</span><span className="text-xs text-muted-foreground tabular-nums">{formatMoney(item.price * quantity)}</span></span>
                <QuantityStepper name={item.name} quantity={quantity} onChange={(n) => setQuantity(item.id, n)} />
              </li>
            ))}
          </ul>
          <p className="mt-4 flex justify-between border-t border-border/70 pt-4 font-bold"><span>Total</span><span className="tabular-nums">{formatMoney(cartTotal(lines))}</span></p>
          <Button asChild size="lg" className="mt-3"><Link to="/customer/cart">Review cart</Link></Button>
        </>
      )}
    </aside>
  )
}
