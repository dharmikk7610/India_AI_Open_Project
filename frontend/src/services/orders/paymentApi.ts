import { get, post } from '@/services/api/client'

export const paymentApi = {
  options: () => get<{ sandbox: boolean }>('/payments/options'),
  /** Asks the backend to simulate the provider. The result still has to be read back from the order. */
  simulate: (orderId: string, succeed: boolean) => post<{ status: string }>(`/payments/orders/${orderId}/sandbox`, { succeed }),
}
