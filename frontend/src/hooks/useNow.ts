import { useEffect, useState } from 'react'

/** The current time, refreshed at an interval, for countdowns and "x s ago" labels. */
export function useNow(intervalMs: number) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}
