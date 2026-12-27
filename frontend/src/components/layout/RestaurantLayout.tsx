import { useOrders } from '@/hooks/useOrders'
import { LIVE_REFRESH_MS } from '@/constants/config'
import { DashboardLayout } from './DashboardLayout'

export function RestaurantLayout() {
  const open = useOrders({ status: ['ACCEPTED'], size: 1 }, LIVE_REFRESH_MS)
  return <DashboardLayout role="RESTAURANT" badges={{ '/restaurant/orders': open.data?.total }} />
}
