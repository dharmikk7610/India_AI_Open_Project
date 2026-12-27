import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { OFFER_POLL_MS } from '@/constants/config'
import { riderApi } from '@/services/riders/riderApi'
import { useProfileId } from '@/stores/authStore'
import type { OfferDetails } from '@/types/api'

export interface LiveOffer extends OfferDetails {
  /** On this device's clock, derived from the time left that the server reported. */
  deadline: number
}

export function useOffers(enabled: boolean) {
  const riderId = useProfileId()
  return useQuery({
    queryKey: ['rider', 'offers', riderId],
    queryFn: async (): Promise<LiveOffer[]> => {
      const offers = await riderApi.offers(riderId)
      const now = Date.now()
      return offers.map((o) => ({ ...o, deadline: now + o.expires_in_ms }))
    },
    refetchInterval: enabled ? OFFER_POLL_MS : false,
    refetchIntervalInBackground: true,
    enabled,
  })
}

export function useAnswerOffer() {
  const riderId = useProfileId()
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ offer, accept }: { offer: OfferDetails; accept: boolean }) => {
      if (accept) await riderApi.accept(riderId, offer.offer_id)
      else await riderApi.reject(riderId, offer.offer_id)
    },
    onSuccess: (_result, { accept }) => { toast.success(accept ? 'Delivery accepted' : 'Offer rejected') },
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey: ['rider'] }),
      client.invalidateQueries({ queryKey: ['orders'] }),
    ]),
  })
}
