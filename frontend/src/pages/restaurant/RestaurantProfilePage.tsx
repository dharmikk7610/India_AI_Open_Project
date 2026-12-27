import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { PageHeader } from '@/components/common/PageHeader'
import { LoadingCards, QueryView } from '@/components/common/States'
import { Field } from '@/components/forms/Field'
import { LocationPicker } from '@/components/maps/LocationPicker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { restaurantSchema, type RestaurantForm } from '@/schemas/forms'
import { errorMessage } from '@/services/api/errors'
import { restaurantApi } from '@/services/restaurants/restaurantApi'
import { useAuthStore, useProfileId } from '@/stores/authStore'
import type { Restaurant } from '@/types/api'
import type { LatLng } from '@/types/geo'

export function RestaurantProfilePage() {
  const id = useProfileId()
  const logout = useAuthStore((s) => s.logout)
  const restaurant = useQuery({ queryKey: ['restaurant', id], queryFn: () => restaurantApi.get(id), refetchOnWindowFocus: false })
  return (
    <div className="max-w-3xl">
      <PageHeader title="Restaurant profile" description="This is what customers see" actions={<Button variant="outline" onClick={logout}>Log out</Button>} />
      <QueryView query={restaurant} loading={<div className="grid gap-4"><LoadingCards className="h-40" /></div>}>
        {(r) => <EditForm key={r.id} restaurant={r} />}
      </QueryView>
    </div>
  )
}

function EditForm({ restaurant: r }: { restaurant: Restaurant }) {
  const client = useQueryClient()
  const [position, setPosition] = useState<LatLng>({ lat: r.lat, lng: r.lng })
  const form = useForm<RestaurantForm>({
    resolver: zodResolver(restaurantSchema),
    defaultValues: { name: r.name, cuisine: r.cuisine, description: r.description, address: r.address, image_url: r.image_url ?? '', avg_prep_minutes: r.avg_prep_minutes, open: r.open },
  })
  const save = useMutation({
    mutationFn: (v: RestaurantForm) => restaurantApi.update(r.id, { ...v, ...position, image_url: v.image_url || null }),
    meta: { silent: true },
    onSuccess: (updated) => {
      client.setQueryData(['restaurant', r.id], updated)
      void client.invalidateQueries({ queryKey: ['me'] })
      toast.success('Profile saved')
    },
  })
  const { errors } = form.formState
  return (
    <form noValidate className="space-y-5 panel p-5" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
      <Controller control={form.control} name="open" render={({ field }) => (
        <label className="flex items-center justify-between gap-4 rounded-lg bg-muted p-4">
          <span><b className="block">Taking orders</b><span className="text-sm text-muted-foreground">Switch off to stop new orders. Current ones continue.</span></span>
          <Switch checked={field.value} onCheckedChange={field.onChange} />
        </label>
      )} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={errors.name?.message}><Input {...form.register('name')} /></Field>
        <Field label="Cuisine" hint="For example: Gujarati" error={errors.cuisine?.message}><Input {...form.register('cuisine')} /></Field>
      </div>
      <Field label="Description" error={errors.description?.message}><Textarea rows={2} {...form.register('description')} /></Field>
      <Field label="Address" error={errors.address?.message}><Input {...form.register('address')} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Usual preparation time (minutes)" hint="Used for delivery estimates" error={errors.avg_prep_minutes?.message}><Input type="number" min="0" {...form.register('avg_prep_minutes', { valueAsNumber: true })} /></Field>
        <Field label="Image address" hint="Optional link to a picture" error={errors.image_url?.message}><Input type="url" {...form.register('image_url')} /></Field>
      </div>
      <div><p className="mb-1.5 text-sm font-medium">Pickup location for riders</p><LocationPicker value={position} onChange={setPosition} /></div>
      {save.error && <p role="alert" className="text-sm text-destructive">{errorMessage(save.error)}</p>}
      <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save profile'}</Button>
    </form>
  )
}
