import { formatMoney } from '@/utils/format'

/** The backend charges the price of the dishes and nothing else, so that is what this says. */
export function PriceSummary({ total }: { total: number }) {
  return (
    <dl className="space-y-2 text-sm">
      <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatMoney(total)}</dd></div>
      <div className="flex justify-between"><dt>Delivery fee</dt><dd className="font-medium text-success">Free</dd></div>
      <div className="flex justify-between"><dt>Taxes</dt><dd className="text-muted-foreground">None added</dd></div>
      <div className="flex justify-between border-t pt-3 text-base font-bold"><dt>Total</dt><dd>{formatMoney(total)}</dd></div>
    </dl>
  )
}
