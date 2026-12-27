import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck, CreditCard, LoaderCircle, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PaymentBadge } from '@/components/common/StatusBadge'
import { paymentApi } from '@/services/orders/paymentApi'
import type { Order } from '@/types/api'
import { formatMoney } from '@/utils/format'

/** Everything shown here comes from the order as the backend reports it, never from the outcome of a click. */
export function PaymentPanel({ order }: { order: Order }) {
  const client = useQueryClient()
  const options = useQuery({ queryKey: ['payment-options'], queryFn: paymentApi.options, staleTime: Infinity })
  const pay = useMutation({
    mutationFn: (succeed: boolean) => paymentApi.simulate(order.id, succeed),
    onSettled: () => client.invalidateQueries({ queryKey: ['order', order.id] }),
  })
  const status = order.payment_status
  const payable = order.status === 'PLACED' && (status === 'PENDING' || status === 'FAILED')
  return (
    <section className="panel p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold"><CreditCard className="size-4.5" aria-hidden /> Payment</h2>
        <PaymentBadge status={status} />
      </div>
      <div aria-live="polite" className="mt-3 text-sm">
        {status === 'SUCCEEDED' && <p className="flex items-center gap-2 text-success"><CircleCheck className="size-4" aria-hidden /> Test payment of {formatMoney(order.total)} confirmed. No real money was charged.</p>}
        {status === 'REFUND_PENDING' && <p>The test payment of {formatMoney(order.total)} is marked for refund. No real money was charged, so none will be returned.</p>}
        {status === 'FAILED' && <p className="flex items-center gap-2 text-destructive"><TriangleAlert className="size-4" aria-hidden /> The payment failed. Your order is kept, but not yet sent to the kitchen.</p>}
        {status === 'PENDING' && order.status === 'CANCELLED' && <p className="text-muted-foreground">The order was cancelled before payment. Nothing was charged.</p>}
        {status === 'PENDING' && payable && <p className="flex items-center gap-2 text-muted-foreground"><LoaderCircle className="size-4 animate-spin" aria-hidden /> Waiting for the payment provider to confirm {formatMoney(order.total)}.</p>}
      </div>
      {payable && options.data?.sandbox && (
        <div className="mt-4 rounded-lg border border-dashed p-3">
          <p className="mb-2 text-xs text-muted-foreground">Test payments: no real money moves. The backend simulates the payment provider.</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={pay.isPending} onClick={() => pay.mutate(true)}>{pay.isPending ? 'Processing…' : `Pay ${formatMoney(order.total)} (simulated)`}</Button>
            <Button variant="outline" disabled={pay.isPending} onClick={() => pay.mutate(false)}>Simulate a failed payment</Button>
          </div>
        </div>
      )}
    </section>
  )
}
