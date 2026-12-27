import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { QuantityStepper } from '@/components/common/QuantityStepper'
import { Button } from '@/components/ui/button'
import { useCartStore } from '@/stores/cartStore'
import type { MenuItem } from '@/types/api'

export function AddToCart({ item, restaurant, disabled }: { item: MenuItem; restaurant: { id: string; name: string }; disabled?: boolean }) {
  const { restaurant: current, lines, add, setQuantity } = useCartStore()
  const quantity = lines.find((l) => l.item.id === item.id)?.quantity ?? 0
  if (quantity > 0) return <QuantityStepper name={item.name} quantity={quantity} onChange={(n) => setQuantity(item.id, n)} />

  const put = () => {
    add(restaurant, item)
    toast.success(`${item.name} added to your cart`)
  }
  const button = (onClick?: () => void) => (
    <Button size="sm" variant="outline" className="border-primary/40 text-primary" disabled={disabled || !item.available}
      onClick={onClick} aria-label={`Add ${item.name}`}>{item.available ? <><Plus /> Add</> : 'Sold out'}</Button>
  )
  if (!current || current.id === restaurant.id) return button(put)
  return (
    <ConfirmDialog trigger={button()} title="Start a new cart?" confirm="Start new cart" cancel="Keep current cart" onConfirm={put}
      description={`Your cart has dishes from ${current.name}. One order can only come from one restaurant.`} />
  )
}
