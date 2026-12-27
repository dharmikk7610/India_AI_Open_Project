import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { LatLng } from '@/types/geo'

export interface DeliveryLocation extends LatLng {
  address: string
}

interface PreferencesState {
  /** Where to deliver. The API stores it per order, so the default lives on this device. */
  delivery: DeliveryLocation | null
  setDelivery: (delivery: DeliveryLocation) => void
  /** Icons only, which leaves more room for the page. */
  sidebarCollapsed: boolean
  toggleSidebar: () => void
}

export const usePreferencesStore = create<PreferencesState>()(
  persist((set) => ({
      delivery: null,
      setDelivery: (delivery) => set({ delivery }),
      sidebarCollapsed: false,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
    }), { name: 'tomato-preferences' }),
)
