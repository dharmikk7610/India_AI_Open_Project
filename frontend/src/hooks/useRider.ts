import { useQuery } from '@tanstack/react-query'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { riderApi } from '@/services/riders/riderApi'
import { useProfileId } from '@/stores/authStore'
import { startOfToday } from '@/utils/format'

export function useRider() {
  const id = useProfileId()
  const since = startOfToday()
  return useQuery({ queryKey: ['rider', 'self', id, since], queryFn: () => riderApi.get(id, since), refetchInterval: LIVE_REFRESH_MS })
}
