import type { LatLng, RiderId } from '../types.ts'
import {
  WALK_M_PER_MIN,
  commonMeetPoint,
  haversineKm,
  personalMeetOnSpine,
  type Circle,
} from './corridor.ts'

export type ShareRiderInput = {
  riderId: RiderId
  pickup: LatLng
  dropoff: LatLng
  originCircle: Circle
  destCircle: Circle
  maxWalkMin: number
}

export type ShareRiderSnap = {
  board: LatLng
  alight: LatLng
  walkMin: number
}

export type ShareRoutePlan = {
  spineA: LatLng
  spineB: LatLng
  byRider: Partial<Record<RiderId, ShareRiderSnap>>
}

// 速度與圓半徑同一常數。
export function walkMinBetween(from: LatLng, to: LatLng): number {
  return Math.max(0, Math.ceil(haversineKm(from, to) / (WALK_M_PER_MIN / 1000)))
}

// 先定匿名走廊，再各人在自己 Max walk 內扣到軸上。圈無交集則回 null。
export function planShareRoute(riders: ShareRiderInput[]): ShareRoutePlan | null {
  if (riders.length < 2) return null
  const spineA = commonMeetPoint(riders.map((rider) => rider.originCircle))
  const spineB = commonMeetPoint(riders.map((rider) => rider.destCircle))
  if (!spineA || !spineB) return null

  const byRider: ShareRoutePlan['byRider'] = {}
  for (const rider of riders) {
    const board = personalMeetOnSpine(rider.pickup, rider.originCircle, spineA, spineB)
    const alight = personalMeetOnSpine(rider.dropoff, rider.destCircle, spineA, spineB)
    // 步行上限是上車前加下車後的「合計」。每一端單獨不會超過上限（步行圈半徑就是上限），
    // 但兩端加起來可能超過；超過時這個人撞牆，由 fitV1 改成自己搭，不在這裡偷偷壓低。
    byRider[rider.riderId] = {
      board,
      alight,
      walkMin: walkMinBetween(rider.pickup, board) + walkMinBetween(rider.dropoff, alight),
    }
  }
  return { spineA, spineB, byRider }
}
