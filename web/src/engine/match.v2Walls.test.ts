import { describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../data'
import { hitsWall, runMatch, usernameForRider, type MatchSeed, type WallInput } from './match'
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

function wallsOfSeed(seed: MatchSeed): WallInput {
  return {
    maxWalkMin: seed.routePage.maxWalkMin,
    maxDetourMin: seed.routePage.extraTimeMin,
    accessibility: seed.routePage.accessible,
    luggageCount: seed.routePage.bags,
  }
}

describe('runMatch：v1 與 v2 都不讓任何人撞牆', () => {
  const ids = ['A', 'B', 'C', 'D'] as const
  const groups: (typeof ids)[number][][] = []
  for (let mask = 3; mask < 16; mask += 1) {
    const group = ids.filter((_, bit) => mask & (1 << bit))
    if (group.length >= 2) groups.push(group)
  }
  const tightness = [
    {},
    { maxWalkMin: 1 },
    { maxWalkMin: 2, maxDetourMin: 1 },
    { maxDetourMin: 1 },
  ]

  for (const group of groups) {
    for (const patch of tightness) {
      it(`${group.join('')} 牆 ${JSON.stringify(patch)}`, () => {
        const seeds = group.map((id, index) => seedFrom(id, index === 0 ? patch : {}))
        const record = runMatch(seeds)
        if (record.status !== 'settled') return
        // v1 就撞牆的人在協商前改自己搭；留下來協商的人 v1、v2 都不撞牆。
        const sharing = record.riders.filter((rider) => !rider.kicked)
        for (const rider of sharing) {
          const seed = seeds.find((item) => item.username === rider.username)!
          expect(hitsWall(rider.v1, wallsOfSeed(seed))).toBe(false)
          expect(hitsWall(rider.v2, wallsOfSeed(seed))).toBe(false)
        }
        for (const rider of record.riders.filter((item) => item.kicked)) {
          expect(rider.outcome).toBe('solo')
          expect(rider.finalFare).toBe(rider.v1.soloFare)
        }
        // 一台車一次跳表：共乘的人付的加起來等於整趟車資。
        const paid = sharing.reduce((acc, rider) => acc + rider.finalFare, 0)
        expect(paid).toBe(record.trip?.meter)
      })
    }
  }
})
