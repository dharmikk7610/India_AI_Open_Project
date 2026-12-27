import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isFinished, STATUS_LABEL } from '@/constants/orders'
import { orderApi, type OrderFilter } from '@/services/orders/orderApi'
import type { OrderStatus } from '@/types/api'

export function useOrders(filter: OrderFilter, refetchInterval: number | false = false) {
  return useQuery({
    queryKey: ['orders', filter],
    queryFn: ({ signal }) => orderApi.list(filter, signal),
    placeholderData: keepPreviousData,
    refetchInterval,
  })
}

export function useOrder(id: string, refetchInterval: number | false = 10_000) {
  return useQuery({
    queryKey: ['order', id],
    queryFn: ({ signal }) => orderApi.get(id, signal),
    refetchInterval: (q) => (q.state.data && isFinished(q.state.data.status) ? false : refetchInterval),
  })
}

export function useSetOrderStatus() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (v: { id: string; status: OrderStatus; reason?: string }) => orderApi.setStatus(v.id, v.status, v.reason),
    onSuccess: (order) => {
      client.setQueryData(['order', order.id], order)
      toast.success(order.status === 'CANCELLED' ? 'Order cancelled' : `Order is now: ${STATUS_LABEL[order.status]}`)
    },
    // Also after a refusal: a conflict means this screen was out of date.
    onSettled: (_order, _error, v) => Promise.all([
      client.invalidateQueries({ queryKey: ['orders'] }),
      client.invalidateQueries({ queryKey: ['order', v.id] }),
      client.invalidateQueries({ queryKey: ['stats'] }),
      client.invalidateQueries({ queryKey: ['rider'] }),
      client.invalidateQueries({ queryKey: ['admin'] }),
    ]),
  })
}
