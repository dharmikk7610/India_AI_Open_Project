import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { MenuItem } from '@/types/api'

export interface CartLine {
  item: MenuItem
  quantity: number
}

interface CartState {
  /** One restaurant per order, as the API requires. */
  restaurant: { id: string; name: string } | null
  lines: CartLine[]
  /** Identifies this checkout. It changes with the contents, and survives reloads so a retry stays a retry. */
  checkoutKey: string
  add: (restaurant: { id: string; name: string }, item: MenuItem, quantity?: number) => void
  setQuantity: (itemId: string, quantity: number) => void
  clear: () => void
}

export const MAX_QUANTITY = 100
const EMPTY = { restaurant: null, lines: [] }
const newKey = () => crypto.randomUUID()

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      ...EMPTY,
      checkoutKey: newKey(),
      add: (restaurant, item, quantity = 1) => set((s) => {
        const lines = s.restaurant?.id === restaurant.id ? s.lines : []
        const found = lines.some((l) => l.item.id === item.id)
        return {
          restaurant,
          checkoutKey: newKey(),
          lines: found
            ? lines.map((l) => (l.item.id === item.id ? { item, quantity: Math.min(MAX_QUANTITY, l.quantity + quantity) } : l))
            : [...lines, { item, quantity }],
        }
      }),
      setQuantity: (itemId, quantity) => set((s) => {
        const lines = s.lines
          .map((l) => (l.item.id === itemId ? { ...l, quantity: Math.min(MAX_QUANTITY, quantity) } : l))
          .filter((l) => l.quantity > 0)
        return { lines, restaurant: lines.length ? s.restaurant : null, checkoutKey: newKey() }
      }),
      clear: () => set({ ...EMPTY, checkoutKey: newKey() }),
    }),
    { name: 'tomato-cart' },
  ),
)

export const cartTotal = (lines: CartLine[]) => lines.reduce((sum, l) => sum + Math.round(l.item.price * 100) * l.quantity, 0) / 100
export const cartCount = (lines: CartLine[]) => lines.reduce((sum, l) => sum + l.quantity, 0)
