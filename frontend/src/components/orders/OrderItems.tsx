import type { Order } from '@/types/api'
import { formatMoney } from '@/utils/format'

export function OrderItems({ order }: { order: Pick<Order, 'items' | 'total'> }) {
  return (
    <div>
      <ul className="space-y-2 text-sm">
        {order.items.map((i, n) => (
          <li key={n} className="flex justify-between gap-3">
            <span><b>{i.quantity} ×</b> {i.name}</span><span className="shrink-0">{formatMoney(i.unit_price * i.quantity)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex justify-between border-t pt-3 font-bold"><span>Total</span><span>{formatMoney(order.total)}</span></p>
    </div>
  )
}
