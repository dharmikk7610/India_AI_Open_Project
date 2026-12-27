import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ApiError } from '@/services/api/errors'
import { trackOrder, type ConnectionState } from '@/services/tracking/trackingApi'
import type { TrackingView } from '@/types/api'

interface TrackingState {
  view: TrackingView | null
  connection: ConnectionState
  error: ApiError | null
}

/** Live position, status and ETA of one order. Order details are refetched when the stream reports a change. */
export function useOrderTracking(orderId: string): TrackingState {
  const client = useQueryClient()
  const [state, setState] = useState<TrackingState>({ view: null, connection: 'connecting', error: null })

  useEffect(() => {
    setState({ view: null, connection: 'connecting', error: null })
    return trackOrder(orderId, {
      onEvent: (type, view) => {
        // A replayed status after a reconnect carries no position; keep the last one until the snapshot follows.
        setState((s) => ({ ...s, view: type === 'status' && view.lat === null && s.view ? { ...s.view, status: view.status } : view }))
        if (type === 'status' || type === 'assigned' || type === 'snapshot') {
          void client.invalidateQueries({ queryKey: ['order', orderId] })
          void client.invalidateQueries({ queryKey: ['orders'] })
        }
      },
      onConnection: (connection, error) => setState((s) => ({ ...s, connection, error: error ?? null })),
    })
  }, [orderId, client])

  return state
}
