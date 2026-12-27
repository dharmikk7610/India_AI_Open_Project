import { useEffect } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '@/stores/authStore'
import type { Role } from '@/types/api'
import { HOME } from './navigation'

/** Decides which pages to show. Access itself is enforced by the API on every request. */
export function RequireRole({ role }: { role: Role }) {
  const session = useAuthStore((s) => s.session)
  const location = useLocation()
  useSessionExpiry()
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (session.role !== role) return <Navigate to={HOME[session.role]} replace />
  return <Outlet />
}

export function PublicOnly() {
  const session = useAuthStore((s) => s.session)
  const from = (useLocation().state as { from?: string } | null)?.from
  if (!session) return <Outlet />
  // Back to the page that asked for a login, if it belongs to this role.
  const home = HOME[session.role]
  return <Navigate to={from?.startsWith(home.slice(0, home.lastIndexOf('/') + 1)) ? from : home} replace />
}

export function HomeRedirect() {
  const session = useAuthStore((s) => s.session)
  return <Navigate to={session ? HOME[session.role] : '/login'} replace />
}

function useSessionExpiry() {
  const expiresAt = useAuthStore((s) => s.session?.expiresAt)
  const expire = useAuthStore((s) => s.expire)
  useEffect(() => {
    if (!expiresAt) return
    const timer = setTimeout(expire, Math.min(2 ** 31 - 1, Math.max(0, expiresAt - Date.now())))
    return () => clearTimeout(timer)
  }, [expiresAt, expire])
}
