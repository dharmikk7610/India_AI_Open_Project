import { get, post } from '@/services/api/client'
import type { AcceptedOffer, AvailabilityStatus, LocationPing, OfferDetails, Rider } from '@/types/api'

export const riderApi = {
  get: (id: string, since: string) => get<Rider>(`/riders/${id}`, { since }),
  offers: (id: string) => get<OfferDetails[]>(`/riders/${id}/offers/details`),
  accept: (id: string, offerId: string) => post<AcceptedOffer>(`/riders/${id}/offers/${offerId}/accept`),
  reject: (id: string, offerId: string) => post<{ status: string }>(`/riders/${id}/offers/${offerId}/reject`),
  ping: (id: string, position: LocationPing) => post<{ status: string }>(`/riders/${id}/location`, position),
  setOnBreak: (id: string, onBreak: boolean) => post<{ status: AvailabilityStatus }>(`/riders/${id}/availability`, { on_break: onBreak }),
}
