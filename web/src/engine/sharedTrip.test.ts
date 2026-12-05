import { describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../data'
import type { RiderId } from '../types'
import { snapshotRoutePage, type RoutePageSnapshot } from './routePage'
import { planShareRoute } from './shareRoute'
import { roadFactorOf, sharedTrip, speedKmhOf, STOP_MIN, type SharedTripRider } from './sharedTrip'
import { soloMeter } from './taxiTariff'

const twTime = (hour: number) => Date.UTC(2026, 11, 4, hour - 8)

function pageOf(id: 'A' | 'B' | 'C' | 'D', km = 2.4, min = 12): RoutePageSnapshot {
  const demand = cloneHsinchuRider(id)
  return snapshotRoutePage({
    pickup: demand.origin!,
    dropoff: demand.destination!,
    soloDurationMin: min,
    soloDistanceKm: km,
    extraTimeMin: demand.maxDetourMin,
    maxWalkMin: demand.maxWalkMin,
    bags: demand.luggageCount,
    accessible: demand.accessibility,
    extraPay: demand.extraPay,
    notes: demand.rawText,
  })
}

function ridersOf(ids: ('A' | 'B' | 'C' | 'D')[]): SharedTripRider[] {
  return ids.map((id) => ({ riderId: id as RiderId, routePage: pageOf(id) }))
}

function planOf(riders: SharedTripRider[]) {
  const plan = planShareRoute(
    riders.map(({ riderId, routePage }) => ({
      riderId,
      pickup: routePage.pickup,
      dropoff: routePage.dropoff,
      originCircle: routePage.originCircle,
      destCircle: routePage.destCircle,
      maxWalkMin: routePage.maxWalkMin,
    })),
  )
  if (!plan) throw new Error('no plan')
  return plan
}

describe('roadFactorOf / speedKmhOf', () => {
  it('道路係數至少是 1', () => {
    expect(roadFactorOf(ridersOf(['A', 'B']))).toBeGreaterThanOrEqual(1)
  })

  it('車速 = 總道路距離 ÷ 總時間', () => {
    // 每人 2.4 km、12 分鐘 → 12 km/h。
    expect(speedKmhOf(ridersOf(['A', 'B']))).toBeCloseTo(12)
  })

  it('沒有路線資料時用預設值', () => {
    const blank = ridersOf(['A']).map((rider) => ({
      ...rider,
      routePage: { ...rider.routePage, soloDistanceKm: 0, soloDurationMin: 0 },
    }))
    expect(roadFactorOf(blank)).toBe(1.3)
    expect(speedKmhOf(blank)).toBe(30)
  })
})

describe('sharedTrip 一台車跑一趟', () => {
  const riders = ridersOf(['A', 'B'])
  const plan = planOf(riders)
  const day = sharedTrip(riders, plan, twTime(14))

  it('距離、時間、總車資都是正數，地區是新竹', () => {
    expect(day.distanceKm).toBeGreaterThan(0)
    expect(day.durationMin).toBeGreaterThan(0)
    expect(day.meter).toBeGreaterThanOrEqual(100)
    expect(day.tariffId).toBe('hsinchu')
  })

  it('每個人的乘車時間不超過整趟時間（四捨五入）', () => {
    for (const { riderId } of riders) {
      const ride = day.rideMinByRider[riderId]!
      expect(ride).toBeGreaterThanOrEqual(1)
      expect(ride).toBeLessThanOrEqual(Math.round(day.durationMin))
    }
  })

  it('夜間整趟只加一次夜間加成', () => {
    const night = sharedTrip(riders, plan, twTime(23))
    expect(night.meter - day.meter).toBe(20)
  })

  it('同一條路兩人共乘，總車資低於兩人各自搭的總和', () => {
    const soloSum = riders.reduce(
      (acc, { routePage }) =>
        acc +
        soloMeter({
          pickup: routePage.pickup,
          distanceKm: routePage.soloDistanceKm,
          durationMin: routePage.soloDurationMin,
          atMs: twTime(14),
        }),
      0,
    )
    expect(day.meter).toBeLessThan(soloSum)
  })
})

describe('sharedTrip 停靠時間', () => {
  it('整趟時間 = 開車時間 + 中間每站 STOP_MIN 分鐘', () => {
    const riders = ridersOf(['A', 'B'])
    const trip = sharedTrip(riders, planOf(riders), twTime(14))
    const driveMin = (trip.distanceKm / speedKmhOf(riders)) * 60
    const stopMin = trip.durationMin - driveMin
    // 兩人最多 4 站，中間最多 2 站。
    expect(stopMin).toBeGreaterThanOrEqual(0)
    expect(stopMin).toBeLessThanOrEqual(2 * STOP_MIN + 1e-9)
    expect(Number.isInteger(Math.round(stopMin * 1e6) / 1e6)).toBe(true)
  })
})
