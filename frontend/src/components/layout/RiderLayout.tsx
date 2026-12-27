import { useRiderDuty } from '@/hooks/riderDuty'
import { useOffers } from '@/hooks/useOffers'
import { Pill } from '@/components/common/StatusBadge'
import { DashboardLayout } from './DashboardLayout'
import { RiderDutyProvider } from './RiderDutyProvider'

export function RiderLayout() {
  return <RiderDutyProvider><Inner /></RiderDutyProvider>
}

function Inner() {
  const duty = useRiderDuty()
  const offers = useOffers(duty.onDuty)
  return (
    <DashboardLayout role="RIDER" bottomNav badges={{ '/rider/offers': duty.onDuty ? offers.data?.length : undefined }}
      status={<Pill tone={!duty.onDuty ? 'neutral' : duty.problem ? 'danger' : 'success'}>
        {!duty.onDuty ? 'Off duty' : duty.problem ? 'Location problem' : duty.simulated ? 'On duty · simulated GPS' : 'On duty'}
      </Pill>} />
  )
}
