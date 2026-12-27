import { get, post } from '@/services/api/client'
import type { CreateOrderRequest, Order, OrderPage, OrderStatus } from '@/types/api'

export interface OrderFilter {
  status?: OrderStatus[]
  since?: string
  q?: string
  page?: number
  size?: number
}

export const orderApi = {
  /** The server returns only what the caller may see. */
  list: (filter: OrderFilter = {}, signal?: AbortSignal) => get<OrderPage>('/orders', filter, signal),
  get: (id: string, signal?: AbortSignal) => get<Order>(`/orders/${id}`, undefined, signal),
  /** Reuse the key when retrying the same checkout, so a retry can never create a second order. */
  create: (body: CreateOrderRequest, idempotencyKey: string) =>
    post<Order>('/orders', body, { 'Idempotency-Key': idempotencyKey }),
  setStatus: (id: string, status: OrderStatus, reason?: string) => post<Order>(`/orders/${id}/status`, { status, reason }),
  rate: (id: string, stars: number) => post<Order>(`/orders/${id}/rating`, { stars }),
}
