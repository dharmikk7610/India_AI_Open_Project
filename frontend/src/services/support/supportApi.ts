import { post } from '@/services/api/client'
import type { SupportAnswer } from '@/types/api'

export const supportApi = {
  ask: (orderId: string, question: string) => post<SupportAnswer>('/support/ask', { order_id: orderId, question }),
}
