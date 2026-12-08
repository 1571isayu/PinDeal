import type { LatLng, RiderId } from '../types.ts'
import {
  WALK_M_PER_MIN,
  commonMeetPoint,
  haversineKm,
  personalMeetOnSpine,
  projectOntoSegment,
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

function centroid(points: LatLng[]): LatLng {
  const lat = points.reduce((acc, point) => acc + point.lat, 0) / points.length
  const lng = points.reduce((acc, point) => acc + point.lng, 0) / points.length
  return { lat, lng }
}

// 先定匿名走廊，再各人在自己 Max walk 內扣到軸上。
// 上車（或下車）這一端的步行圈有交集：大家走到同一條走廊上集合。
// 沒有交集（例如住在城市不同地方）：車子到每個人門口接（或送到門口），這一端不用走路；
// 走廊端點取這一端所有門口的中心。多停的站與繞的路由「車上最多多坐」的牆決定誰坐得下。
// 有人的上車點在走廊上排在自己的下車點之後（方向相反）時回 null。
export function planShareRoute(riders: ShareRiderInput[]): ShareRoutePlan | null {
  if (riders.length < 2) return null
  const meetA = commonMeetPoint(riders.map((rider) => rider.originCircle))
  const meetB = commonMeetPoint(riders.map((rider) => rider.destCircle))
  const spineA = meetA ?? centroid(riders.map((rider) => rider.pickup))
  const spineB = meetB ?? centroid(riders.map((rider) => rider.dropoff))
  if (haversineKm(spineA, spineB) < 0.05) return null

  const byRider: ShareRoutePlan['byRider'] = {}
  for (const rider of riders) {
    const board = meetA ? personalMeetOnSpine(rider.pickup, rider.originCircle, spineA, spineB) : { ...rider.pickup }
    const alight = meetB ? personalMeetOnSpine(rider.dropoff, rider.destCircle, spineA, spineB) : { ...rider.dropoff }
    if (projectOntoSegment(board, spineA, spineB).tLine >= projectOntoSegment(alight, spineA, spineB).tLine) return null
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
