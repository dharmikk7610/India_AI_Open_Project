import { useNow } from '@/hooks/useNow'
import { formatAgo } from '@/utils/format'

/** Ticks by itself, so the page around it does not have to redraw every second. */
export function Ago({ at }: { at: string }) {
  return <time dateTime={at}>{formatAgo(at, useNow(1_000))}</time>
}
