import { zodResolver } from '@hookform/resolvers/zod'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { Field } from '@/components/forms/Field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { deliverySchema, type DeliveryForm } from '@/schemas/forms'
import { usePreferencesStore } from '@/stores/preferencesStore'
import type { LatLng } from '@/types/geo'

const LocationPicker = lazy(() => import('@/components/maps/LocationPicker').then((m) => ({ default: m.LocationPicker })))

export function DeliveryLocationDialog({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Where should we deliver?</DialogTitle>
          <DialogDescription>The rider goes to the pin. The address tells them which door.</DialogDescription>
        </DialogHeader>
        <LocationForm onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

function LocationForm({ onSaved }: { onSaved: () => void }) {
  const { delivery, setDelivery } = usePreferencesStore()
  const [position, setPosition] = useState<LatLng | null>(delivery && { lat: delivery.lat, lng: delivery.lng })
  const [pinMissing, setPinMissing] = useState(false)
  const form = useForm<DeliveryForm>({ resolver: zodResolver(deliverySchema), defaultValues: { address: delivery?.address ?? '' } })
  return (
    <form noValidate className="space-y-4" onSubmit={form.handleSubmit(({ address }) => {
      if (!position) return setPinMissing(true)
      setDelivery({ ...position, address })
      onSaved()
    })}>
      <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}><LocationPicker value={position} onChange={(p) => { setPosition(p); setPinMissing(false) }} /></Suspense>
      {pinMissing && <p role="alert" className="text-sm text-destructive">Place the pin on the map first.</p>}
      <Field label="Address" hint="Building, floor, street and landmark" error={form.formState.errors.address?.message}>
        <Input autoComplete="street-address" {...form.register('address')} />
      </Field>
      <Button type="submit" className="w-full">Deliver here</Button>
    </form>
  )
}
