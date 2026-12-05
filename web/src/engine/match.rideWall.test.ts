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

describe('乘車時間照共乘路線算', () => {
  it('v1 乘車時間來自整趟共乘，不再是固定的獨乘 + 4 分', () => {
    const record = runMatch([seedFrom('A'), seedFrom('B'), seedFrom('C')])
    expect(record.status).toBe('settled')
    for (const rider of record.riders) {
      expect(rider.v1.rideMin).toBeLessThanOrEqual(Math.round(record.trip!.durationMin))
    }
  })

  it('共乘路線讓人坐太久時，他在協商前改自己搭，其他人照樣共乘', () => {
    // Yu 只能多坐 0 分；三人共乘時 Yu 要坐 14 分，超過獨乘 12 分。
    const record = runMatch([seedFrom('A', { maxDetourMin: 0 }), seedFrom('B'), seedFrom('C')])
    const yu = record.riders.find((rider) => rider.username === 'Yu')!
    expect(yu.kicked).toBe(true)
    expect(yu.outcome).toBe('solo')
    expect(yu.finalFare).toBe(yu.v1.soloFare)
    const sharing = record.riders.filter((rider) => rider.outcome === 'share')
    expect(sharing.map((rider) => rider.username).sort()).toEqual(['Chiang', 'Lin'])
    expect(sharing.reduce((acc, rider) => acc + rider.finalFare, 0)).toBe(record.trip?.meter)
  })

  it('多坐的時間在牆內時不被排除', () => {
    const record = runMatch([seedFrom('A', { maxDetourMin: 2 }), seedFrom('B'), seedFrom('C')])
    expect(record.riders.every((rider) => !rider.kicked)).toBe(true)
  })
})
