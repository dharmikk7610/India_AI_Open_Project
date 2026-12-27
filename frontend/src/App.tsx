import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { toast, Toaster } from 'sonner'
import { AppRoutes } from '@/routes/AppRoutes'
import { errorMessage, toApiError } from '@/services/api/errors'
import { useAuthStore } from '@/stores/authStore'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      // The default waits silently while offline, which looks like endless loading. Failing shows the error and "Try again".
      networkMode: 'always',
      refetchOnReconnect: true,
      // Only problems that may pass on their own are worth repeating.
      retry: (failures, e) => failures < 2 && (toApiError(e).status === 0 || toApiError(e).status >= 500),
    },
    // Otherwise a click made offline would be sent later, unasked: an old offer accepted, an order cancelled.
    mutations: { networkMode: 'always' },
  },
  mutationCache: new MutationCache({
    onError: (e, _variables, _context, mutation) => {
      if (!mutation.meta?.silent && toApiError(e).status !== 401) toast.error(errorMessage(e))
    },
  }),
})

export function App() {
  const token = useAuthStore((s) => s.session?.token)
  // One user's data must never flash up for the next one.
  useEffect(() => () => queryClient.clear(), [token])
  useEffect(() => {
    const id = 'offline'
    const offline = () => void toast.warning('You are offline. What you see may be out of date.', { id, duration: Infinity })
    const online = () => void toast.dismiss(id)
    if (!navigator.onLine) offline()
    window.addEventListener('offline', offline)
    window.addEventListener('online', online)
    return () => {
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', online)
    }
  }, [])
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter><AppRoutes /></BrowserRouter>
      <Toaster position="bottom-right" mobileOffset={{ bottom: 80 }} richColors closeButton />
    </QueryClientProvider>
  )
}
