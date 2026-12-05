import { describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../data'
import { runMatch, usernameForRider, type MatchSeed } from './match'
import { snapshotRoutePage } from './routePage'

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

describe('要輪椅位的人在門口上下車', () => {
  const record = runMatch([seedFrom('A', { accessibility: true }), seedFrom('B'), seedFrom('D')])
  const yu = record.riders.find((rider) => rider.username === 'Yu')!

  it('仍然可以共乘', () => {
    expect(yu.outcome).toBe('share')
  })

  it('v1、v2 與成交結果的步行都是 0', () => {
    expect(yu.v1.walkMin).toBe(0)
    expect(yu.v2.walkMin).toBe(0)
    expect(yu.finalWalkMin).toBe(0)
  })

  it('其他人走到他的門口附近，步行仍在自己的上限內', () => {
    for (const rider of record.riders.filter((item) => item.username !== 'Yu')) {
      expect(rider.finalWalkMin).toBeLessThanOrEqual(rider.routePage.maxWalkMin)
    }
  })
})
