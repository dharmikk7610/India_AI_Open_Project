import { Link } from 'react-router-dom'
import { Pill } from '@/components/common/StatusBadge'
import { useOverview } from '@/hooks/useAdmin'
import { DashboardLayout } from './DashboardLayout'

export function AdminLayout() {
  const { data, error } = useOverview()
  return <DashboardLayout role="ADMIN" badges={{ '/admin/dispatch': data && data.failed_assignments + data.awaiting_dispatch }}
    status={error ? <Pill tone="danger">Not updating</Pill> : data && (
      <Link to="/admin/dispatch" className="rounded-full">
        {data.failed_assignments ? <Pill tone="danger">{data.failed_assignments} without a rider</Pill>
          : data.awaiting_dispatch ? <Pill tone="pending">{data.awaiting_dispatch} finding a rider</Pill> : <Pill tone="success">Dispatch clear</Pill>}
      </Link>
    )} />
}
