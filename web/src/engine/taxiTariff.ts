import type { LatLng, RiderDemand } from '../types.ts'
import { haversineKm } from './corridor.ts'

// 各地區的計程車跳表費率。用「上車地點」選地區（計程車按營業區域的費率跳表）。
// 來源：各縣市政府公告（2026 年查證）。費率會調整，改這張表即可。
// - nightExtraNt：夜間（23:00–06:00，以上車時間為準）每趟加收。null 表示還沒查到，先不加。
// - 春節加成每年日期不同，還沒做。
export type TaxiTariff = {
  id: string
  name: string
  // 地區代表點：用最近的代表點決定地區（近似；正式版應改用行政區判斷）。
  center: LatLng
  flagNt: number
  flagKm: number
  incrementM: number
  incrementNt: number
  waitSec: number
  waitNt: number
  nightExtraNt: number | null
}

export const TARIFFS: TaxiTariff[] = [
  {
    // 新竹縣、市：日間起程 1250 m 100 元；夜間起程 120 元（等於夜間多 20 元）。
    id: 'hsinchu',
    name: 'Hsinchu',
    center: { lat: 24.8039, lng: 120.9647 },
    flagNt: 100,
    flagKm: 1.25,
    incrementM: 200,
    incrementNt: 5,
    waitSec: 80,
    waitNt: 5,
    nightExtraNt: 20,
  },
  {
    // 大臺北（臺北、新北、基隆）。
    id: 'taipei',
    name: 'Greater Taipei',
    center: { lat: 25.0478, lng: 121.517 },
    flagNt: 85,
    flagKm: 1.25,
    incrementM: 200,
    incrementNt: 5,
    waitSec: 60,
    waitNt: 5,
    nightExtraNt: 20,
  },
  {
    // 桃園：夜間規則還沒查到。
    id: 'taoyuan',
    name: 'Taoyuan',
    center: { lat: 24.9937, lng: 121.301 },
    flagNt: 90,
    flagKm: 1.25,
    incrementM: 200,
    incrementNt: 5,
    waitSec: 80,
    waitNt: 5,
    nightExtraNt: null,
  },
  {
    id: 'taichung',
    name: 'Taichung',
    center: { lat: 24.1477, lng: 120.6736 },
    flagNt: 85,
    flagKm: 1.25,
    incrementM: 200,
    incrementNt: 5,
    waitSec: 60,
    waitNt: 5,
    nightExtraNt: 20,
  },
]

// 舊名稱：新竹費率。
export const HSINCHU_TAXI = TARIFFS[0]!

// 用最近的地區代表點選費率。
export function tariffAt(point: LatLng): TaxiTariff {
  let best = TARIFFS[0]!
  let bestKm = Infinity
  for (const tariff of TARIFFS) {
    const km = haversineKm(point, tariff.center)
    if (km < bestKm) {
      best = tariff
      bestKm = km
    }
  }
  return best
}

// 夜間 23:00–06:00（臺灣時間，UTC+8），以上車時間為準。
export function isNightAt(atMs: number): boolean {
  const hour = new Date(atMs + 8 * 3600_000).getUTCHours()
  return hour >= 23 || hour < 6
}

// TODO(user-confirm): Demo 巡航。不是法令。用來估「慢速（低於 5 km/h）」的時間。
export const DEMO_CRUISE_KMH = 30

export function extraDistanceJumps(distanceKm: number, tariff: TaxiTariff = HSINCHU_TAXI): number {
  if (distanceKm <= tariff.flagKm) return 0
  const extraM = (distanceKm - tariff.flagKm) * 1000
  return Math.ceil(extraM / tariff.incrementM)
}

export function waitJumps(delaySec: number, tariff: TaxiTariff = HSINCHU_TAXI): number {
  if (delaySec <= 0) return 0
  return Math.floor(delaySec / tariff.waitSec)
}

// 總時間扣掉以巡航速度開完全程的時間，當成慢速時間（近似）。
export function delaySecFromTrip(distanceKm: number, durationMin: number): number {
  const movingSec = (distanceKm / DEMO_CRUISE_KMH) * 3600
  return Math.max(0, Math.round(durationMin * 60 - movingSec))
}

// 一趟跳表：起程 + 續程 + 延滯 + 夜間（每趟一次）。
export function taxiMeter(input: {
  tariff: TaxiTariff
  distanceKm: number
  delaySec?: number
  night?: boolean
}): number {
  const { tariff } = input
  const distance = tariff.flagNt + extraDistanceJumps(input.distanceKm, tariff) * tariff.incrementNt
  const wait = waitJumps(input.delaySec ?? 0, tariff) * tariff.waitNt
  const night = input.night ? (tariff.nightExtraNt ?? 0) : 0
  return distance + wait + night
}

// 舊介面：新竹費率的一趟跳表。
export function hsinchuMeter(input: { distanceKm: number; delaySec?: number; night?: boolean }): number {
  return taxiMeter({ tariff: HSINCHU_TAXI, ...input })
}

// 一個人自己搭的車資：用上車地點的費率，距離與時間來自此人自己的路線。
export function soloMeter(input: {
  pickup: LatLng
  distanceKm: number
  durationMin: number
  atMs: number
}): number {
  return taxiMeter({
    tariff: tariffAt(input.pickup),
    distanceKm: input.distanceKm,
    delaySec: delaySecFromTrip(input.distanceKm, input.durationMin),
    night: isNightAt(input.atMs),
  })
}

// 還沒選上下車點時沒有車資，回傳 0。前端只有直線距離時的估算。
export function soloFareFromDemand(demand: RiderDemand, atMs = Date.now()): number {
  const origin = demand.origin
  const dest = demand.destination
  if (!origin || !dest) return 0
  const distanceKm = haversineKm(origin, dest)
  const cruiseDurationMin = Math.max(1, Math.round((distanceKm / DEMO_CRUISE_KMH) * 60))
  return soloMeter({ pickup: origin, distanceKm, durationMin: cruiseDurationMin, atMs })
}
