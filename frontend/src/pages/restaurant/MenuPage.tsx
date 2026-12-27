import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2, UtensilsCrossed } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, LoadingCards, QueryView } from '@/components/common/States'
import { DishCard } from '@/components/food/DishCard'
import { MenuItemDialog } from '@/components/forms/MenuItemDialog'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { restaurantApi } from '@/services/restaurants/restaurantApi'
import { useProfileId } from '@/stores/authStore'
import type { MenuItem } from '@/types/api'

export function MenuPage() {
  const id = useProfileId()
  const menu = useQuery({ queryKey: ['menu', id], queryFn: () => restaurantApi.menu(id) })
  const categories = [...new Set(menu.data?.map((i) => i.category))]
  const add = <MenuItemDialog restaurantId={id} categories={categories}><Button><Plus /> Add dish</Button></MenuItemDialog>
  return (
    <>
      <PageHeader title="Menu" description="What customers can order, at these prices" actions={!!menu.data?.length && add} />
      <QueryView query={menu} loading={<div className="grid gap-4 lg:grid-cols-2"><LoadingCards count={4} className="h-36" /></div>}>
        {(items) => items.length === 0
          ? <EmptyState icon={UtensilsCrossed} title="Your menu is empty" action={add}>Customers can order once you add a dish.</EmptyState>
          : categories.map((c) => (
            <section key={c} className="mb-8">
              <h2 className="mb-3 text-lg font-bold">{c}</h2>
              <div className="grid gap-4 lg:grid-cols-2">
                {items.filter((i) => i.category === c).map((i) => <DishCard key={i.id} item={i} action={<ItemActions restaurantId={id} item={i} categories={categories} />} />)}
              </div>
            </section>
          ))}
      </QueryView>
    </>
  )
}

function ItemActions({ restaurantId, item, categories }: { restaurantId: string; item: MenuItem; categories: string[] }) {
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: ['menu', restaurantId] })
  const toggle = useMutation({
    mutationFn: (available: boolean) => {
      const { id, restaurant_id: _restaurant, ...body } = item
      return restaurantApi.updateItem(restaurantId, id, { ...body, available })
    },
    onSettled: refresh,
  })
  const remove = useMutation({
    mutationFn: () => restaurantApi.removeItem(restaurantId, item.id),
    onSuccess: () => { toast.success(`${item.name} removed`) },
    onSettled: refresh,
  })
  return (
    <div className="flex items-center gap-1">
      <Switch aria-label={`${item.name} is available`} checked={toggle.isPending ? toggle.variables : item.available} disabled={toggle.isPending} onCheckedChange={(v) => toggle.mutate(v)} className="mr-1" />
      <MenuItemDialog restaurantId={restaurantId} item={item} categories={categories}><Button variant="ghost" size="icon-sm" aria-label={`Edit ${item.name}`}><Pencil /></Button></MenuItemDialog>
      <ConfirmDialog destructive title={`Remove ${item.name}?`} description="Customers can no longer order it. Past orders keep it." confirm="Remove dish" onConfirm={() => remove.mutate()}
        trigger={<Button variant="ghost" size="icon-sm" aria-label={`Remove ${item.name}`}><Trash2 /></Button>} />
    </div>
  )
}
