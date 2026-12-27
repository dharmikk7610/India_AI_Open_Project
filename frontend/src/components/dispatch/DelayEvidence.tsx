import { useQuery } from '@tanstack/react-query'
import { LoadingCards, QueryView } from '@/components/common/States'
import { Pill } from '@/components/common/StatusBadge'
import { DELAY_LABEL } from '@/constants/orders'
import { adminApi } from '@/services/admin/adminApi'

/** The backend's own delay classification with the evidence it is based on. */
export function DelayEvidence({ orderId }: { orderId: string }) {
  const delay = useQuery({ queryKey: ['admin', 'delay', orderId], queryFn: () => adminApi.delay(orderId), refetchInterval: 15_000 })
  return (
    <QueryView query={delay} loading={<LoadingCards count={1} className="h-12" />}>
      {(d) => (
        <div className="text-sm">
          <p className="flex flex-wrap items-center gap-2"><Pill tone={d.delayed ? 'pending' : 'success'}>{d.delayed ? DELAY_LABEL[d.reason] : 'On time'}</Pill>
            {d.delayed && <span className="text-xs text-muted-foreground">{Math.round(d.confidence * 100)}% confidence</span>}</p>
          {d.evidence.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">{d.evidence.map((e) => <li key={e}>{e}</li>)}</ul>}
        </div>
      )}
    </QueryView>
  )
}
