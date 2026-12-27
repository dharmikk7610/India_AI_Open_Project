import { api, post } from '@/services/api/client'
import { DEFAULT_CENTER } from '@/constants/config'
import type { MenuItem, Restaurant, Role, TokenResponse } from '@/types/api'
import { DEMO_RESTAURANTS } from './demoData'

/**
 * Demo accounts are real rows created by the backend's evaluation endpoint (EVAL_ENABLED=true). Demo mode therefore
 * runs on the real API and the real dispatch engine; only the people and their movements are simulated.
 */
export interface DemoAccount extends TokenResponse {
  id: string
  label: string
}

interface Actor {
  id: string
  token: string
}

/** Setup acts for several accounts at once, so the token is passed explicitly. */
function asActor({ token }: Actor) {
  const headers = { Authorization: `Bearer ${token}` }
  return {
    get: async <T>(url: string) => (await api.get<T>(url, { headers })).data,
    post: async <T>(url: string, body: unknown) => (await api.post<T>(url, body, { headers })).data,
    put: async (url: string, body: unknown) => { await api.put(url, body, { headers }) },
  }
}

const STORAGE = 'tomato-demo-accounts'
const TOKEN_SECONDS = 11 * 3600

export function loadDemoAccounts(): DemoAccount[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE) ?? 'null') as { until: number; accounts: DemoAccount[] } | null
    return saved && saved.until > Date.now() ? saved.accounts : []
  } catch {
    return []
  }
}

export async function createDemoAccounts(): Promise<DemoAccount[]> {
  const created = await post<{ riders: Actor[]; restaurants: Actor[]; customers: Actor[] }>('/eval/actors', {
    riders: 1, restaurants: DEMO_RESTAURANTS.length, customers: 1, near: DEFAULT_CENTER, rider_capacity: 2,
  })
  await Promise.all(created.restaurants.map(async (actor, i) => {
    const { menu, ...profile } = DEMO_RESTAURANTS[i]
    const current = await asActor(actor).get<Restaurant>(`/restaurants/${actor.id}`)
    await asActor(actor).put(`/restaurants/${actor.id}`, { ...profile, image_url: null, lat: current.lat, lng: current.lng, open: true })
    await Promise.all(menu.map((item) => asActor(actor).post<MenuItem>(`/restaurants/${actor.id}/menu`, item)))
  }))
  await Promise.all([
    asActor(created.customers[0]).put('/auth/me', { name: 'Demo Customer' }),
    asActor(created.riders[0]).put('/auth/me', { name: 'Demo Rider' }),
  ])
  const account = (role: Role, label: string, a: Actor): DemoAccount => ({ id: a.id, role, label, token: a.token, expires_in_seconds: TOKEN_SECONDS })
  const accounts = [
    account('CUSTOMER', 'Demo Customer', created.customers[0]),
    ...created.restaurants.map((r, i) => account('RESTAURANT', DEMO_RESTAURANTS[i].name, r)),
    account('RIDER', 'Demo Rider', created.riders[0]),
  ]
  localStorage.setItem(STORAGE, JSON.stringify({ until: Date.now() + TOKEN_SECONDS * 1000, accounts }))
  return accounts
}
