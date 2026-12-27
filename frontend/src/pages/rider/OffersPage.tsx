import { Power, Radio } from 'lucide-react'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { DutyCard } from '@/components/layout/DutyCard'
import { OfferCard } from '@/components/orders/OfferCard'
import { useRiderDuty } from '@/hooks/riderDuty'
import { useOffers } from '@/hooks/useOffers'

export function OffersPage() {
  const { onDuty } = useRiderDuty()
  const offers = useOffers(onDuty)
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Offers" description="You have 30 seconds to answer. After that, the offer goes to the next rider." />
      {!onDuty ? <div className="space-y-4"><DutyCard /><EmptyState icon={Power} title="You are off duty">Offers only reach riders who are on duty.</EmptyState></div> : (
        <QueryView query={offers} loading={<LoadingCards count={1} className="h-64" />}>
          {(list) => list.length === 0
            ? <EmptyState icon={Radio} title="No offers right now">New ones appear here within a couple of seconds.</EmptyState>
            : <ul className="space-y-4">{list.map((o) => <OfferCard key={o.offer_id} offer={o} />)}</ul>}
        </QueryView>
      )}
    </div>
  )
}
