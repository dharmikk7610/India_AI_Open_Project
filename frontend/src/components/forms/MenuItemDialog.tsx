import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactNode } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { menuItemSchema, type MenuItemForm } from '@/schemas/forms'
import { errorMessage } from '@/services/api/errors'
import { restaurantApi } from '@/services/restaurants/restaurantApi'
import type { MenuItem } from '@/types/api'
import { Field } from './Field'

export function MenuItemDialog({ restaurantId, item, categories, children }: { restaurantId: string; item?: MenuItem; categories: string[]; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{item ? 'Edit dish' : 'Add a dish'}</DialogTitle><DialogDescription>Changes apply to new orders. Placed orders keep their price.</DialogDescription></DialogHeader>
        <ItemForm restaurantId={restaurantId} item={item} categories={categories} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

function ItemForm({ restaurantId, item, categories, onDone }: { restaurantId: string; item?: MenuItem; categories: string[]; onDone: () => void }) {
  const client = useQueryClient()
  const listId = useId()
  const form = useForm<MenuItemForm>({
    resolver: zodResolver(menuItemSchema),
    defaultValues: item ? { ...item, image_url: item.image_url ?? '' }
      : { name: '', category: categories[0] ?? '', description: '', price: undefined, vegetarian: true, image_url: '', available: true },
  })
  const save = useMutation({
    mutationFn: (v: MenuItemForm) => {
      const body = { ...v, image_url: v.image_url || null }
      return item ? restaurantApi.updateItem(restaurantId, item.id, body) : restaurantApi.addItem(restaurantId, body)
    },
    meta: { silent: true },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['menu', restaurantId] })
      void client.invalidateQueries({ queryKey: ['restaurant', restaurantId] })
      toast.success(item ? 'Dish saved' : 'Dish added')
      onDone()
    },
  })
  const { errors } = form.formState
  return (
    <form noValidate className="space-y-4" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
      <Field label="Name" error={errors.name?.message}><Input {...form.register('name')} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" error={errors.category?.message}><Input list={listId} {...form.register('category')} /></Field>
        <Field label="Price (₹)" error={errors.price?.message}><Input type="number" inputMode="decimal" step="0.01" min="0" {...form.register('price', { valueAsNumber: true })} /></Field>
      </div>
      <datalist id={listId}>{categories.map((c) => <option key={c} value={c} />)}</datalist>
      <Field label="Description" error={errors.description?.message}><Textarea rows={2} {...form.register('description')} /></Field>
      <Field label="Image address" hint="Optional link to a picture" error={errors.image_url?.message}><Input type="url" {...form.register('image_url')} /></Field>
      <div className="flex flex-wrap gap-6">
        {(['vegetarian', 'available'] as const).map((name) => (
          <Controller key={name} control={form.control} name={name} render={({ field }) => (
            <label className="flex items-center gap-2 text-sm font-medium"><Switch checked={field.value} onCheckedChange={field.onChange} /> {name === 'vegetarian' ? 'Vegetarian' : 'Available'}</label>
          )} />
        ))}
      </div>
      {save.error && <p role="alert" className="text-sm text-destructive">{errorMessage(save.error)}</p>}
      <Button type="submit" className="w-full" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save dish'}</Button>
    </form>
  )
}
