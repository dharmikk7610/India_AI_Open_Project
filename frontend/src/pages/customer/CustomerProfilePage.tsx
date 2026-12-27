import { MapPin } from 'lucide-react'
import { PageHeader } from '@/components/common/PageHeader'
import { ProfileForm } from '@/components/forms/ProfileForm'
import { DeliveryLocationDialog } from '@/components/layout/DeliveryLocationDialog'
import { Button } from '@/components/ui/button'
import { usePreferencesStore } from '@/stores/preferencesStore'

export function CustomerProfilePage() {
  const delivery = usePreferencesStore((s) => s.delivery)
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Profile" />
      <div className="space-y-5">
        <ProfileForm />
        <section className="panel p-5">
          <h2 className="font-semibold">Delivery address</h2>
          <p className="mt-2 flex items-start gap-2"><MapPin className="mt-0.5 size-4.5 text-brand" aria-hidden /> {delivery?.address ?? 'Not set'}</p>
          <p className="mt-1 mb-4 text-xs text-muted-foreground">Saved on this device and sent with each order.</p>
          <DeliveryLocationDialog><Button variant="outline">{delivery ? 'Change address' : 'Set address'}</Button></DeliveryLocationDialog>
        </section>
      </div>
    </div>
  )
}
