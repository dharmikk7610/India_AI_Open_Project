import { cn } from '@/lib/utils'
import { STATUS_LABEL } from '@/constants/orders'
import type { AvailabilityStatus, DispatchStatus, OrderStatus, PaymentStatus } from '@/types/api'

const STYLE = {
  neutral: 'bg-muted text-muted-foreground',
  pending: 'bg-pending-soft text-pending',
  info: 'bg-info-soft text-info',
  success: 'bg-success-soft text-success',
  danger: 'bg-destructive/10 text-destructive',
}

export function Pill({ tone, children }: { tone: keyof typeof STYLE; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', STYLE[tone])}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {children}
    </span>
  )
}

const ORDER: Record<OrderStatus, keyof typeof STYLE> = {
  PLACED: 'pending', ACCEPTED: 'pending', READY: 'info', PICKED_UP: 'info', DELIVERED: 'success', CANCELLED: 'neutral',
}
export const OrderBadge = ({ status }: { status: OrderStatus }) => <Pill tone={ORDER[status]}>{STATUS_LABEL[status]}</Pill>

const PAYMENT: Record<PaymentStatus, [keyof typeof STYLE, string]> = {
  PENDING: ['pending', 'Payment pending'],
  SUCCEEDED: ['success', 'Paid (test)'],
  FAILED: ['danger', 'Payment failed'],
  REFUND_PENDING: ['pending', 'Test refund pending'],
}
export function PaymentBadge({ status }: { status: PaymentStatus | null }) {
  const [tone, label] = status ? PAYMENT[status] : (['neutral', 'No payment'] as const)
  return <Pill tone={tone}>{label}</Pill>
}

const DISPATCH: Record<DispatchStatus, [keyof typeof STYLE, string]> = {
  NONE: ['neutral', 'Not dispatched'],
  SEARCHING: ['pending', 'Finding a rider'],
  ASSIGNED: ['success', 'Rider assigned'],
  FAILED: ['danger', 'No rider found'],
}
export const DispatchBadge = ({ status }: { status: DispatchStatus }) => <Pill tone={DISPATCH[status][0]}>{DISPATCH[status][1]}</Pill>

const AVAILABILITY: Record<AvailabilityStatus, [keyof typeof STYLE, string]> = {
  ONLINE: ['success', 'Online'], OFFLINE: ['neutral', 'Offline'], ON_BREAK: ['pending', 'Off duty'],
}
export const AvailabilityBadge = ({ status }: { status: AvailabilityStatus }) =>
  <Pill tone={AVAILABILITY[status][0]}>{AVAILABILITY[status][1]}</Pill>

