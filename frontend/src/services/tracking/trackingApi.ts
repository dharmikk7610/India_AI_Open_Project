import { API_BASE_URL } from '@/constants/config'
import { ApiError, errorFromBody, toApiError } from '@/services/api/errors'
import { useAuthStore } from '@/stores/authStore'
import { isFinished } from '@/constants/orders'
import type { TrackingView } from '@/types/api'
import { createSseParser } from './sseParser'

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'closed' | 'failed'
export type TrackingEvent = 'snapshot' | 'assigned' | 'location' | 'status' | 'eta'

export interface TrackingHandlers {
  onEvent: (type: TrackingEvent, view: TrackingView) => void
  onConnection: (state: ConnectionState, error?: ApiError) => void
}

/** The server sends a heartbeat every 15 s; silence for longer than this means a dead connection. */
const SILENCE_MS = 40_000
const MAX_BACKOFF_MS = 15_000

/**
 * Follows an order over Server-Sent Events. EventSource cannot send an Authorization header, so this reads the stream
 * with fetch and keeps the token out of the URL. Reconnects with Last-Event-ID until the order is finished.
 */
export function trackOrder(orderId: string, { onEvent, onConnection }: TrackingHandlers): () => void {
  let stopped = false
  let finished = false
  let attempts = 0
  let lastEventId: string | undefined
  let controller = new AbortController()
  let retry: ReturnType<typeof setTimeout> | undefined

  async function connect() {
    controller = new AbortController()
    let watchdog: ReturnType<typeof setTimeout> | undefined
    const alive = () => {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => controller.abort(), SILENCE_MS)
    }
    try {
      alive()
      const token = useAuthStore.getState().session?.token ?? ''
      const res = await fetch(`${API_BASE_URL}/api/orders/${orderId}/track`, {
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${token}`,
          ...(lastEventId && { 'Last-Event-ID': lastEventId }),
        },
        signal: controller.signal,
        cache: 'no-store',
      })
      if (!res.ok || !res.body) throw errorFromBody(res.status, await res.json().catch(() => null))
      onConnection('live')
      const parse = createSseParser()
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        alive()
        for (const message of parse(value)) {
          attempts = 0
          if (message.id) lastEventId = message.id
          if (message.event === 'heartbeat') continue
          const view = JSON.parse(message.data) as TrackingView
          finished = isFinished(view.status)
          onEvent(message.event as TrackingEvent, view)
        }
      }
    } catch (e) {
      const error = toApiError(e)
      if (!stopped && error.status >= 400 && error.status < 500 && error.status !== 429) {
        stopped = true // retrying cannot help
        if (error.status === 401) useAuthStore.getState().expire()
        onConnection('failed', error)
      }
    } finally {
      clearTimeout(watchdog)
    }
    if (stopped) return
    if (finished) return onConnection('closed')
    onConnection('reconnecting')
    retry = setTimeout(connect, Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempts++))
  }

  onConnection('connecting')
  void connect()
  return () => {
    stopped = true
    clearTimeout(retry)
    controller.abort()
  }
}
