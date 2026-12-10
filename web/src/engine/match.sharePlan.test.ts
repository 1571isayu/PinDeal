import { describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../data'
import { runMatch, USERNAME_TO_RIDER, usernameForRider, type MatchSeed } from './match'
import { snapshotRoutePage } from './routePage'
import { planShareRoute } from './shareRoute'

function seedFrom(id: 'A' | 'B' | 'C' | 'D', patch: Partial<ReturnType<typeof cloneHsinchuRider>> = {}): MatchSeed {
  const demand = { ...cloneHsinchuRider(id), ...patch }
  return {
    username: usernameForRider(id),
    demand,
    routePage: snapshotRoutePage({
      pickup: demand.origin!,
      dropoff: demand.destination!,
      soloDurationMin: 12,
      soloDistanceKm: 2.4,
      extraTimeMin: demand.maxDetourMin,
      maxWalkMin: demand.maxWalkMin,
      bags: demand.luggageCount,
      accessible: demand.accessibility,
      extraPay: demand.extraPay,
      notes: demand.rawText,
    }),
  }
}

function inputsOf(seeds: MatchSeed[]) {
  return seeds.map((seed) => ({
    riderId: USERNAME_TO_RIDER[seed.username],
    pickup: seed.routePage.pickup,
    dropoff: seed.routePage.dropoff,
    originCircle: seed.routePage.originCircle,
    destCircle: seed.routePage.destCircle,
    maxWalkMin: seed.routePage.maxWalkMin,
  }))
}

describe('runMatch sharePlan', () => {
  it('v1 的步行等於原本的走廊計畫；sharePlan 是採用版本的路線，finalWalkMin 跟著它', () => {
    const seeds = [seedFrom('A'), seedFrom('B')]
    const record = runMatch(seeds)
    const planned = planShareRoute(inputsOf(seeds))
    expect(record.status).toBe('settled')
    expect(record.sharePlan).not.toBeNull()
    expect(planned).not.toBeNull()
    // v2 只改停靠站，不改走廊方向。
    expect(record.sharePlan?.spineA).toEqual(planned?.spineA)
    expect(record.sharePlan?.spineB).toEqual(planned?.spineB)
    for (const rider of record.riders) {
      const snap = record.sharePlan?.byRider[rider.riderId]
      expect(rider.v1.walkMin).toBe(planned?.byRider[rider.riderId]?.walkMin)
      expect(rider.finalWalkMin).toBe(snap?.walkMin)
      const adopted = record.adopted === 'v2' ? rider.v2 : rider.v1
      expect(rider.finalWalkMin).toBe(adopted.walkMin)
    }
  })

  it('另一個城市的人：到門口接也繞太遠（撞牆），runMatch 回 solo，且不寫 sharePlan', () => {
    const far = seedFrom('B')
    far.routePage = snapshotRoutePage({
      pickup: { id: 'far-p', name: 'Far pickup', address: '', lat: 25.0478, lng: 121.517 },
      dropoff: { id: 'far-d', name: 'Far dropoff', address: '', lat: 25.0674, lng: 121.6147 },
      soloDurationMin: 25,
      soloDistanceKm: 8,
      extraTimeMin: far.demand.maxDetourMin,
      maxWalkMin: 8,
      bags: far.demand.luggageCount,
      accessible: far.demand.accessibility,
      extraPay: far.demand.extraPay,
      notes: far.demand.rawText,
    })
    const record = runMatch([seedFrom('A'), far])
    expect(record.status).toBe('solo')
    expect(record.adopted).toBe('solo')
    expect(record.sharePlan).toBeNull()
    expect(record.riders.every((rider) => rider.outcome === 'solo')).toBe(true)
  })

  it('有 pitch 不採用、採用 v2 而沒有人被踢時，sharePlan 是 v2 的路線，finalWalkMin 跟著它', () => {
    const seeds = [
      seedFrom('A', { maxDetourMin: 2, priority: 'time' }),
      seedFrom('B', { maxDetourMin: 1, priority: 'walk' }),
      seedFrom('C', { priority: 'walk' }),
    ]
    const record = runMatch(seeds)
    const originalPlan = planShareRoute(inputsOf(seeds))
    expect(record.adopted).toBe('v2')
    expect(record.status).toBe('settled')
    expect(record.riders.every((rider) => !rider.kicked)).toBe(true)
    expect(originalPlan).not.toBeNull()
    expect(record.sharePlan?.spineA).toEqual(originalPlan?.spineA)
    expect(record.sharePlan?.spineB).toEqual(originalPlan?.spineB)
    expect(record.riders.find((rider) => rider.riderId === 'B')?.pitchHeld).toBe(true)
    for (const rider of record.riders) {
      expect(rider.finalWalkMin).toBe(record.sharePlan?.byRider[rider.riderId]?.walkMin)
      expect(rider.finalWalkMin).toBe(rider.v2.walkMin)
    }
  })
})
