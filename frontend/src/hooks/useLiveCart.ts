import { useQuery } from '@tanstack/react-query'
import { restaurantApi } from '@/services/restaurants/restaurantApi'
import { cartTotal, useCartStore } from '@/stores/cartStore'

/** The cart with the menu's current prices. The saved copy may be days old. */
export function useLiveCart() {
  const { restaurant, lines } = useCartStore()
  const id = restaurant?.id ?? ''
  const menu = useQuery({ queryKey: ['menu', id], queryFn: () => restaurantApi.menu(id), enabled: !!id })
  const current = useQuery({ queryKey: ['restaurant', id], queryFn: () => restaurantApi.get(id), enabled: !!id })
  const live = lines.map((line) => {
    const item = menu.data ? menu.data.find((i) => i.id === line.item.id) : line.item
    return { item: item ?? line.item, quantity: line.quantity, unavailable: !item?.available }
  })
  return {
    restaurant,
    lines: live,
    total: cartTotal(live.filter((l) => !l.unavailable)),
    closed: current.data?.open === false,
    blocked: live.some((l) => l.unavailable),
    checked: menu.isSuccess && current.isSuccess,
    error: menu.error ?? current.error,
    recheck: () => Promise.all([menu.refetch(), current.refetch()]),
  }
}
