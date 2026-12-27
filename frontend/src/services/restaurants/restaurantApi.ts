import { del, get, post, put } from '@/services/api/client'
import type { MenuItem, MenuItemInput, PopularDish, Restaurant, RestaurantStats, RestaurantUpdate } from '@/types/api'
import type { LatLng } from '@/types/geo'

export const restaurantApi = {
  search: (q: string, near: LatLng, page = 0, signal?: AbortSignal) => get<Restaurant[]>('/restaurants', { q: q || undefined, ...near, page }, signal),
  get: (id: string, near?: LatLng) => get<Restaurant>(`/restaurants/${id}`, near),
  popularDishes: () => get<PopularDish[]>('/restaurants/popular-dishes'),
  menu: (id: string) => get<MenuItem[]>(`/restaurants/${id}/menu`),
  update: (id: string, body: RestaurantUpdate) => put<Restaurant>(`/restaurants/${id}`, body),
  addItem: (id: string, item: MenuItemInput) => post<MenuItem>(`/restaurants/${id}/menu`, item),
  updateItem: (id: string, itemId: string, item: MenuItemInput) => put<MenuItem>(`/restaurants/${id}/menu/${itemId}`, item),
  removeItem: (id: string, itemId: string) => del(`/restaurants/${id}/menu/${itemId}`),
  stats: (id: string, since: string) => get<RestaurantStats>(`/restaurants/${id}/stats`, { since }),
}
