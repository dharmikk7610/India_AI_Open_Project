import { PageHeader } from '@/components/common/PageHeader'
import { LoadingCards, QueryView } from '@/components/common/States'
import { ProfileForm } from '@/components/forms/ProfileForm'
import { DutyCard } from '@/components/layout/DutyCard'
import { useRider } from '@/hooks/useRider'

export function RiderProfilePage() {
  const rider = useRider()
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Profile" />
      <ProfileForm />
      <DutyCard />
      <section className="panel p-5">
        <h2 className="mb-3 font-semibold">Delivery record</h2>
        <QueryView query={rider} loading={<LoadingCards count={1} className="h-16" />}>
          {(r) => (
            <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              {[['Delivered', r.delivered], ['Offers received', r.offers], ['Accepted', r.accepted], ['Orders at once', r.capacity]].map(([label, value]) => (
                <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="text-xl font-bold">{value}</dd></div>
              ))}
            </dl>
          )}
        </QueryView>
        <p className="mt-4 text-xs text-muted-foreground">Earnings are not recorded in this system.</p>
      </section>
    </div>
  )
}
