import { api, post } from '@/services/api/client'
import { DEFAULT_CENTER } from '@/constants/config'
import type { MenuItem, Role, TokenResponse } from '@/types/api'
import { DEMO_RESTAURANTS } from './demoData'

/**
 * Demo accounts are ordinary accounts, registered through the public API with a random address and password that
 * nobody keeps. Demo mode therefore runs on the real API and the real dispatch engine and needs no special access;
 * only the people and their movements are simulated.
 */
export interface DemoAccount extends TokenResponse {
  id: string
  label: string
}

/** Setup acts for several accounts at once, so the token is passed explicitly. */
const as = (account: DemoAccount) => ({ headers: { Authorization: `Bearer ${account.token}` } })

const STORAGE = 'tomato-demo-accounts'
/** Stop offering an account shortly before its token expires. */
const MARGIN_SECONDS = 5 * 60
/** The kitchens stand around the centre, where the demo rider starts. */
const PLACES = [{ lat: 0.004, lng: -0.003 }, { lat: -0.005, lng: 0.004 }, { lat: 0.006, lng: 0.006 }]

export function loadDemoAccounts(): DemoAccount[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE) ?? 'null') as { until: number; accounts: DemoAccount[] } | null
    return saved && saved.until > Date.now() ? saved.accounts : []
  } catch {
    return []
  }
}

async function register(role: Role, label: string, extra: object = {}): Promise<DemoAccount> {
  const id = crypto.randomUUID()
  const account = await post<TokenResponse & { id: string }>('/auth/register', {
    email: `demo-${id}@example.com`, password: crypto.randomUUID(), role, name: label, ...extra,
  })
  return { ...account, label }
}

export async function createDemoAccounts(): Promise<DemoAccount[]> {
  const [customer, rider, ...restaurants] = await Promise.all([
    register('CUSTOMER', 'Demo Customer'),
    register('RIDER', 'Demo Rider', { capacity: 2 }),
    ...DEMO_RESTAURANTS.map((r, i) => register('RESTAURANT', r.name, place(i))),
  ])
  await Promise.all(restaurants.map(async (account, i) => {
    const { menu, ...profile } = DEMO_RESTAURANTS[i]
    await api.put(`/restaurants/${account.id}`, { ...profile, ...place(i), image_url: null, open: true }, as(account))
    await Promise.all(menu.map((item) => api.post<MenuItem>(`/restaurants/${account.id}/menu`, item, as(account))))
  }))
  const accounts = [customer, ...restaurants, rider]
  const until = Date.now() + (customer.expires_in_seconds - MARGIN_SECONDS) * 1000
  localStorage.setItem(STORAGE, JSON.stringify({ until, accounts }))
  return accounts
}

const place = (i: number) => ({ lat: DEFAULT_CENTER.lat + PLACES[i].lat, lng: DEFAULT_CENTER.lng + PLACES[i].lng })
