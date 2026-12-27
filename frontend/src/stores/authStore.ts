import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { Role, TokenResponse } from '@/types/api'

export interface Session {
  /** Customer, restaurant or rider id; null for admins. */
  id: string | null
  role: Role
  token: string
  expiresAt: number
}

interface AuthState {
  session: Session | null
  /** True after the server or the clock ended the session, so the login page can say why. */
  expired: boolean
  login: (response: TokenResponse) => void
  logout: () => void
  expire: () => void
}

/**
 * Kept in sessionStorage: it ends with the tab, and two tabs can hold two roles.
 * The role here only decides what to show. The server checks the signed token on every request.
 */
export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      session: null,
      expired: false,
      login: (r) => set({
        session: { id: r.id, role: r.role, token: r.token, expiresAt: Date.now() + r.expires_in_seconds * 1000 },
        expired: false,
      }),
      logout: () => set({ session: null, expired: false }),
      expire: () => set({ session: null, expired: true }),
    }),
    { name: 'tomato-session', storage: createJSONStorage(() => sessionStorage), partialize: ({ session }) => ({ session }) },
  ),
)

/** For pages that only exist behind a login. */
export function useProfileId(): string {
  return useAuthStore((s) => s.session?.id) ?? ''
}
