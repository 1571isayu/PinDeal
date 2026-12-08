import type { LatLng, RiderId } from '../types.ts'
import { haversineKm, projectOntoSegment } from './corridor.ts'
import type { RoutePageSnapshot } from './routePage.ts'
import type { ShareRoutePlan } from './shareRoute.ts'
import { delaySecFromTrip, isNightAt, tariffAt, taxiMeter } from './taxiTariff.ts'
import { vehicleFare, vehicleFor } from './vehicle.ts'

// 一團共乘「一台車跑一趟」：從第一個上車點開到最後一個下車點，沿路停每個上下車點。
// 伺服器不直接呼叫地圖服務。路線長度與時間用每個人自己的獨乘路線來估：
// - 道路彎曲係數：獨乘道路距離 ÷ 直線距離
// - 平均車速：獨乘道路距離 ÷ 獨乘時間
// 每停一站（上車或下車，同一點只算一次）多 STOP_MIN 分鐘。

export const STOP_MIN = 1
const DEFAULT_ROAD_FACTOR = 1.3
const DEFAULT_SPEED_KMH = 30

export type SharedTripRider = {
  riderId: RiderId
  routePage: RoutePageSnapshot
}

export type SharedTrip = {
  // 整趟共乘的道路距離（公里）與時間（分鐘）。
  distanceKm: number
  durationMin: number
  // 整趟一次跳表的總車資（照第一個上車點所在地區的費率；大車再乘車種倍數）。
  meter: number
  tariffId: string
  // 每個人從上車到下車坐了幾分鐘。
  rideMinByRider: Partial<Record<RiderId, number>>
  // 車子從第一個上車點出發後，幾分鐘到此人的上車點。
  boardMinByRider: Partial<Record<RiderId, number>>
}

type Stop = { point: LatLng; t: number }

export function roadFactorOf(riders: SharedTripRider[]): number {
  const factors = riders
    .map(({ routePage }) => {
      const straight = haversineKm(routePage.pickup, routePage.dropoff)
      return straight > 0.05 && routePage.soloDistanceKm > 0 ? routePage.soloDistanceKm / straight : null
    })
    .filter((value): value is number => value != null)
  if (factors.length === 0) return DEFAULT_ROAD_FACTOR
  return Math.max(1, factors.reduce((acc, value) => acc + value, 0) / factors.length)
}

export function speedKmhOf(riders: SharedTripRider[]): number {
  const km = riders.reduce((acc, { routePage }) => acc + routePage.soloDistanceKm, 0)
  const min = riders.reduce((acc, { routePage }) => acc + routePage.soloDurationMin, 0)
  return km > 0 && min > 0 ? (km / min) * 60 : DEFAULT_SPEED_KMH
}

// 依走廊方向排好的停靠點，位置太近（10 m 內）的合成一站。
function orderedStops(riders: SharedTripRider[], plan: ShareRoutePlan): Stop[] {
  const raw: Stop[] = []
  for (const { riderId } of riders) {
    const snap = plan.byRider[riderId]
    if (!snap) continue
    for (const point of [snap.board, snap.alight]) {
      raw.push({ point, t: projectOntoSegment(point, plan.spineA, plan.spineB).tLine })
    }
  }
  raw.sort((left, right) => left.t - right.t)
  const merged: Stop[] = []
  for (const stop of raw) {
    const last = merged.at(-1)
    if (last && haversineKm(last.point, stop.point) < 0.01) continue
    merged.push(stop)
  }
  return merged
}

function indexOfPoint(stops: Stop[], point: LatLng): number {
  let best = 0
  let bestKm = Infinity
  stops.forEach((stop, index) => {
    const km = haversineKm(stop.point, point)
    if (km < bestKm) {
      best = index
      bestKm = km
    }
  })
  return best
}

export function sharedTrip(riders: SharedTripRider[], plan: ShareRoutePlan, atMs: number): SharedTrip {
  const stops = orderedStops(riders, plan)
  const factor = roadFactorOf(riders)
  const speed = speedKmhOf(riders)
  // 第 i 站到第 i+1 站的道路距離。
  const legs = stops.slice(1).map((stop, index) => haversineKm(stops[index]!.point, stop.point) * factor)
  const minutesBetween = (from: number, to: number) => {
    const km = legs.slice(from, to).reduce((acc, leg) => acc + leg, 0)
    const middleStops = Math.max(0, to - from - 1)
    return (km / speed) * 60 + middleStops * STOP_MIN
  }

  const distanceKm = legs.reduce((acc, leg) => acc + leg, 0)
  const durationMin = stops.length > 1 ? minutesBetween(0, stops.length - 1) : 0
  const tariff = tariffAt(stops[0]?.point ?? plan.spineA)
  const vehicle = vehicleFor(riders.map(({ routePage }) => ({ accessible: routePage.accessible, bags: routePage.bags })))
  const meter = vehicleFare(
    taxiMeter({
      tariff,
      distanceKm,
      delaySec: delaySecFromTrip(distanceKm, durationMin),
      night: isNightAt(atMs),
    }),
    vehicle,
  )

  const rideMinByRider: Partial<Record<RiderId, number>> = {}
  const boardMinByRider: Partial<Record<RiderId, number>> = {}
  for (const { riderId } of riders) {
    const snap = plan.byRider[riderId]
    if (!snap) continue
    const from = indexOfPoint(stops, snap.board)
    const to = indexOfPoint(stops, snap.alight)
    rideMinByRider[riderId] = Math.max(1, Math.round(minutesBetween(Math.min(from, to), Math.max(from, to))))
    boardMinByRider[riderId] = Math.round(minutesBetween(0, Math.min(from, to)))
  }
  return { distanceKm, durationMin, meter, tariffId: tariff.id, rideMinByRider, boardMinByRider }
}
