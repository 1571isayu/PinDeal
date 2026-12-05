import { useCallback, useEffect, useState } from 'react'
import type { RideView } from './engine/ride'
import { fetchRide, RIDE_POLL_MS } from './engine/rideApi'

// 定時讀自己的叫車狀態，也提供現在時間給倒數用。
export function useRide(): { ride: RideView | null; nowMs: number; setRide: (ride: RideView | null) => void } {
  const [ride, setRideState] = useState<RideView | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const setRide = useCallback((next: RideView | null) => setRideState(next), [])

  useEffect(() => {
    let cancelled = false
    const pull = () => {
      setNowMs(Date.now())
      void fetchRide().then((next) => {
        if (!cancelled) setRideState(next)
      })
    }
    pull()
    const timer = window.setInterval(pull, RIDE_POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  return { ride, nowMs, setRide }
}
