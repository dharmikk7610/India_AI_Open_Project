import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { adminApi } from '@/services/admin/adminApi'
import { startOfToday, timeZone } from '@/utils/format'

export function useOverview() {
  const since = startOfToday()
  return useQuery({ queryKey: ['admin', 'overview', since], queryFn: ({ signal }) => adminApi.overview(since, signal), refetchInterval: LIVE_REFRESH_MS })
}
export function useAnalytics() {
  const since = startOfToday()
  return useQuery({ queryKey: ['admin', 'analytics', since], queryFn: ({ signal }) => adminApi.analytics(since, timeZone, signal), refetchInterval: 30_000 })
}
export function useRiders() {
  const since = startOfToday()
  return useQuery({ queryKey: ['admin', 'riders', since], queryFn: ({ signal }) => adminApi.riders(since, signal), refetchInterval: LIVE_REFRESH_MS })
}
export function useRedispatch() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: adminApi.redispatch,
    onSuccess: () => { toast.success('Searching for a rider again') },
    onSettled: (_r, _e, id) => Promise.all([
      client.invalidateQueries({ queryKey: ['admin'] }), client.invalidateQueries({ queryKey: ['orders'] }), client.invalidateQueries({ queryKey: ['order', id] }),
    ]),
  })
}
