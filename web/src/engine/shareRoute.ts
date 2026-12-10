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
// 不到 10 公尺當作同一個點（避免浮點誤差把「在門口上車」算成走 1 分鐘）。
export function walkMinBetween(from: LatLng, to: LatLng): number {
  const km = haversineKm(from, to)
  if (km < 0.01) return 0
  return Math.ceil(km / (WALK_M_PER_MIN / 1000))
}

function centroid(points: LatLng[]): LatLng {
  const lat = points.reduce((acc, point) => acc + point.lat, 0) / points.length
  const lng = points.reduce((acc, point) => acc + point.lng, 0) / points.length
  return { lat, lng }
}

// 沒有全員共同交集的那一端：照加入順序分組。一個人的步行圈跟某一組所有人都有共同交集，
// 就加入那一組；組裡大家走到交集裡同一個集合點，車子停一站。跟誰都沒交集的人，車子到他門口接。
// 「走路最多」設 0 分鐘的人步行圈就是自己門口：別人走得到他門口才會跟他同一組。
function clusterStops(points: LatLng[], circles: Circle[]): LatLng[] {
  const groups: number[][] = []
  for (let index = 0; index < circles.length; index += 1) {
    const group = groups.find((members) => commonMeetPoint([...members.map((m) => circles[m]!), circles[index]!]) != null)
    if (group) group.push(index)
    else groups.push([index])
  }
  const stops: LatLng[] = []
  for (const members of groups) {
    const meet = members.length > 1 ? commonMeetPoint(members.map((m) => circles[m]!)) : null
    for (const m of members) stops[m] = meet ? { lat: meet.lat, lng: meet.lng } : { lat: points[m]!.lat, lng: points[m]!.lng }
  }
  return stops
}

// 先定匿名走廊，再各人在自己 Max walk 內扣到軸上。
// 上車（或下車）這一端全員步行圈有共同交集：大家走到同一條走廊上集合。
// 沒有全員交集（例如住在城市不同地方）：步行圈有重疊的人走到同一個集合點，跟誰都沒重疊的人
// 車子到門口接（或送到門口）。走廊端點取這一端所有停靠點的中心。
// 多停的站與繞的路由「車上最多多坐」的牆決定誰坐得下。
// 有人的上車點在走廊上排在自己的下車點之後（方向相反）時回 null。
export function planShareRoute(riders: ShareRiderInput[]): ShareRoutePlan | null {
  if (riders.length < 2) return null
  const meetA = commonMeetPoint(riders.map((rider) => rider.originCircle))
  const meetB = commonMeetPoint(riders.map((rider) => rider.destCircle))
  const stopsA = meetA ? null : clusterStops(riders.map((rider) => rider.pickup), riders.map((rider) => rider.originCircle))
  const stopsB = meetB ? null : clusterStops(riders.map((rider) => rider.dropoff), riders.map((rider) => rider.destCircle))
  const spineA = meetA ?? centroid(stopsA!)
  const spineB = meetB ?? centroid(stopsB!)
  if (haversineKm(spineA, spineB) < 0.05) return null

  const byRider: ShareRoutePlan['byRider'] = {}
  for (const [index, rider] of riders.entries()) {
    const board = meetA ? personalMeetOnSpine(rider.pickup, rider.originCircle, spineA, spineB) : stopsA![index]!
    const alight = meetB ? personalMeetOnSpine(rider.dropoff, rider.destCircle, spineA, spineB) : stopsB![index]!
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

// 上車順序：依真正的上車點（集合點或門口）在走廊上的位置排。
// 在同一點（10 m 內）上車的人順序相同；不同點依序是 1、2、3…。
export function boardOrdersOf(plan: ShareRoutePlan, riderIds: RiderId[]): Partial<Record<RiderId, number>> {
  const items = riderIds
    .map((riderId) => ({ riderId, board: plan.byRider[riderId]?.board }))
    .filter((item): item is { riderId: RiderId; board: LatLng } => item.board != null)
    .map((item) => ({ ...item, t: projectOntoSegment(item.board, plan.spineA, plan.spineB).tLine }))
    .sort((left, right) => left.t - right.t || left.riderId.localeCompare(right.riderId))
  const orders: Partial<Record<RiderId, number>> = {}
  const stops: LatLng[] = []
  for (const item of items) {
    const index = stops.findIndex((stop) => haversineKm(stop, item.board) < 0.01)
    if (index === -1) stops.push(item.board)
    orders[item.riderId] = index === -1 ? stops.length : index + 1
  }
  return orders
}
