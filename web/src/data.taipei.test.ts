import { describe, expect, it } from 'vitest'
import { cloneRider } from './data'
import { haversineKm } from './engine/corridor'
import { runMatch, usernameForRider, type MatchSeed } from './engine/match'
import { parseDemand } from './engine/parse'
import { snapshotRoutePage } from './engine/routePage'

// demo 帳號預設在台北。用接近真實的獨乘路線（道路 = 直線 × 1.3，時速 22 km）確認 demo 能成團。
const DAY = Date.parse('2026-12-05T06:00:00.000Z')

function seedFrom(id: 'A' | 'B' | 'C' | 'D'): MatchSeed {
  const demand = cloneRider(id)
  const km = haversineKm(demand.origin!, demand.destination!) * 1.3
  return {
    username: usernameForRider(id),
    demand,
    routePage: snapshotRoutePage({
      pickup: demand.origin!,
      dropoff: demand.destination!,
      soloDurationMin: Math.round((km / 22) * 60),
      soloDistanceKm: Number(km.toFixed(1)),
      extraTimeMin: demand.maxDetourMin,
      maxWalkMin: demand.maxWalkMin,
      bags: demand.luggageCount,
      accessible: demand.accessibility,
      extraPay: demand.extraPay,
      notes: demand.rawText,
    }),
  }
}

describe('台北 demo 人設', () => {
  it('Yu、Lin、Chiang、Yang 的上下車點', () => {
    expect(['A', 'B', 'C', 'D'].map((id) => cloneRider(id as 'A').origin?.name)).toEqual([
      '國立臺北教育大學',
      '國北教大實小',
      '捷運科技大樓站',
      '國立臺北教育大學',
    ])
    expect(['A', 'B', 'C', 'D'].map((id) => cloneRider(id as 'A').destination?.name)).toEqual([
      '臺北車站',
      '中山',
      '臺北車站',
      '臺北車站',
    ])
  })

  it('「我最在意」：Yu 準時、Lin 便宜、Chiang 少走路、Yang 少繞路；備註不重複上面選過的', () => {
    expect(['A', 'B', 'C', 'D'].map((id) => parseDemand(cloneRider(id as 'A')).priority)).toEqual([
      'time',
      'price',
      'walk',
      'direct',
    ])
    for (const id of ['A', 'B', 'C', 'D'] as const) {
      const { rawText, origin, destination } = cloneRider(id)
      expect(rawText).not.toContain(origin!.name)
      expect(rawText).not.toContain(destination!.name)
    }
  })

  it('三人（Yu、Lin、Chiang）與四人都能共乘成團，用台北的費率', () => {
    for (const ids of [['A', 'B', 'C'], ['A', 'C'], ['B', 'C'], ['A', 'B', 'C', 'D']] as const) {
      const record = runMatch(ids.map(seedFrom), DAY)
      expect(record.status).toBe('settled')
      expect(record.riders.every((rider) => rider.outcome === 'share')).toBe(true)
      expect(record.trip?.tariffId).toBe('taipei')
      for (const rider of record.riders) expect(rider.finalFare).toBeLessThan(rider.v1.soloFare)
    }
  })
})
