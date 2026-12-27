import type { DelayReason, OrderStatus } from '@/types/api'

export const ORDER_FLOW: OrderStatus[] = ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP', 'DELIVERED']

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Preparing',
  READY: 'Ready',
  PICKED_UP: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}

export const DELAY_LABEL: Record<DelayReason | 'ON_TIME', string> = {
  ON_TIME: 'On time',
  RESTAURANT_PREPARATION_DELAY: 'Slow preparation',
  RIDER_UNAVAILABLE: 'No rider free',
  RIDER_ACCEPTANCE_TIMEOUT: 'Offers not accepted',
  TRAFFIC_DELAY: 'Slow journey',
  LOCATION_STALE: 'Rider location lost',
  PAYMENT_DELAY: 'Late payment',
  UNKNOWN: 'Unknown',
}

export const isFinished = (status: OrderStatus) => status === 'DELIVERED' || status === 'CANCELLED'
