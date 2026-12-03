import { Navigate, Outlet } from 'react-router-dom'
import { useTrip } from '../TripContext'
import type { Place, RiderDemand } from '../types'

// 路線、配對、付款、追蹤頁都需要上下車點。還沒選時回到選地點的頁面。
// 重新整理時，上次的設定還在載入；等載入完再判斷。
export function RequirePlaces() {
  const { you, setupLoading } = useTrip()
  if (setupLoading) return null
  if (!you.origin || !you.destination) return <Navigate to="/ride/demand" replace />
  return <Outlet />
}

// 只在 RequirePlaces 內的頁面使用：此時上下車點一定已經選好。
export function placesOf(you: RiderDemand): { origin: Place; destination: Place } {
  if (!you.origin || !you.destination) throw new Error('places_not_set')
  return { origin: you.origin, destination: you.destination }
}
