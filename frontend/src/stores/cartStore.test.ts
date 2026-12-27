import { beforeEach, expect, test } from 'vitest'
import type { MenuItem } from '@/types/api'
import { cartCount, cartTotal, useCartStore } from './cartStore'

const item = (id: string, price: number) => ({ id, price, name: id }) as MenuItem
const cart = () => useCartStore.getState()

beforeEach(() => cart().clear())

test('adds up without floating point drift', () => {
  cart().add({ id: 'r', name: 'R' }, item('a', 0.1), 3)
  cart().add({ id: 'r', name: 'R' }, item('b', 0.2))
  cart().add({ id: 'r', name: 'R' }, item('b', 0.2))
  expect(cartTotal(cart().lines)).toBe(0.7)
  expect(cartCount(cart().lines)).toBe(5)
})

test('switching restaurant starts a new cart', () => {
  cart().add({ id: 'r1', name: 'R1' }, item('a', 5))
  cart().add({ id: 'r2', name: 'R2' }, item('b', 7))
  expect(cart().restaurant?.id).toBe('r2')
  expect(cart().lines.map((l) => l.item.id)).toEqual(['b'])
})

test('the checkout key changes with the contents and only then', () => {
  cart().add({ id: 'r', name: 'R' }, item('a', 5))
  const key = cart().checkoutKey
  expect(cart().checkoutKey).toBe(key)
  cart().setQuantity('a', 2)
  expect(cart().checkoutKey).not.toBe(key)
  cart().setQuantity('a', 0)
  expect(cart().restaurant).toBeNull()
})
