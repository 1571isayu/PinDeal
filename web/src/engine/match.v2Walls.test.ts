import { describe, expect, it } from 'vitest'
import { cloneRider } from '../data'
import { placeById } from '../geo'
import {
  hitsWall,
  runMatch,
  usernameForRider,
  v2WithinWalls,
  type MatchSeed,
  type OfferSlice,
  type Pitch,
  type WallInput,
} from './match'
import { snapshotRoutePage } from './routePage'

function slice(partial: Partial<OfferSlice> = {}): OfferSlice {
  return {
    walkMin: 3,
    rideMin: 22,
    fare: 140,
    soloFare: 200,
    soloRideMin: 20,
    accessible: true,
    luggageOk: true,
    ...partial,
  }
}

function walls(partial: Partial<WallInput> = {}): WallInput {
  return {
    maxWalkMin: 8,
    maxDetourMin: 10,
    accessibility: false,
    luggageCount: 1,
    ...partial,
  }
}

const PRICE: Pitch = { axis: 'fare', give: 'walk', note: '' }
const TIME: Pitch = { axis: 'ontime', give: 'fare', note: '' }
const COMFORT: Pitch = { axis: 'walk', give: 'fare', note: '' }

function fareSum(slices: OfferSlice[]): number {
  return slices.reduce((acc, item) => acc + item.fare, 0)
}

describe('v2WithinWalls 淺層', () => {
  it('全部 pitch 都不撞牆時，全部採用', () => {
    const { slices, held } = v2WithinWalls([slice(), slice()], [TIME, PRICE], [walls(), walls()])
    expect(held).toEqual([false, false])
    expect(slices[0]?.rideMin).toBe(21)
    expect(slices[1]?.walkMin).toBe(5)
  })

  it('車資總和不變', () => {
    const v1 = [slice({ fare: 140 }), slice({ fare: 120 }), slice({ fare: 100 })]
    const { slices } = v2WithinWalls(v1, [TIME, COMFORT, PRICE], [walls(), walls(), walls()])
    expect(fareSum(slices)).toBe(fareSum(v1))
  })

  it('沒有 pitch 被採用時，v2 等於 v1', () => {
    const v1 = [slice({ walkMin: 8 }), slice({ walkMin: 8 })]
    const tight = walls({ maxWalkMin: 8 })
    const { slices, held } = v2WithinWalls(v1, [PRICE, PRICE], [tight, tight])
    expect(held).toEqual([true, true])
    expect(slices).toEqual(v1)
  })
})

describe('v2WithinWalls 撞牆時不採用', () => {
  it('多走 2 分會超過 Max walk，此人的 pitch 不採用', () => {
    const v1 = [slice({ walkMin: 7 }), slice()]
    const { slices, held } = v2WithinWalls(v1, [PRICE, TIME], [walls({ maxWalkMin: 8 }), walls()])
    expect(held).toEqual([true, false])
    expect(slices[0]?.walkMin).toBe(7)
    expect(slices[1]?.rideMin).toBe(21)
  })

  it('多坐 1 分會超過 Extra time，此人的 pitch 不採用', () => {
    const giveRide: Pitch = { axis: 'fare', give: 'ride', note: '' }
    const v1 = [slice({ rideMin: 30 }), slice()]
    const { held } = v2WithinWalls(v1, [giveRide, TIME], [walls({ maxDetourMin: 10 }), walls()])
    expect(held[0]).toBe(true)
  })

  it('多付 8 元會不低於獨乘，此人的 pitch 不採用', () => {
    const v1 = [slice({ fare: 195 }), slice({ fare: 120 })]
    const { slices, held } = v2WithinWalls(v1, [TIME, TIME], [walls(), walls()])
    expect(held[0]).toBe(true)
    expect(slices[0]?.fare).toBe(195)
  })

  it('最後一人吃 residual 後撞牆時，不採用另一份會動車資的 pitch', () => {
    // 第一人要便宜 8 元。差額由最後一人付。最後一人原本已接近獨乘價，所以撞牆。
    const v1 = [slice({ fare: 140 }), slice({ fare: 195 })]
    const { slices, held } = v2WithinWalls(v1, [PRICE, COMFORT], [walls(), walls()])
    expect(held[0]).toBe(true)
    for (const [index, item] of slices.entries()) {
      expect(hitsWall(item, walls())).toBe(false)
      expect(item.fare).toBeLessThan(v1[index]!.soloFare)
    }
    expect(fareSum(slices)).toBe(fareSum(v1))
  })
})

function seedFrom(id: 'A' | 'B' | 'C' | 'D', patch: Partial<ReturnType<typeof cloneRider>> = {}): MatchSeed {
  const demand = { ...cloneRider(id), ...patch }
  return {
    username: usernameForRider(id),
    demand,
    routePage: snapshotRoutePage({
      pickup: placeById(demand.originId),
      dropoff: placeById(demand.destinationId),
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
        for (const rider of record.riders) {
          const seed = seeds.find((item) => item.username === rider.username)!
          expect(hitsWall(rider.v1, wallsOfSeed(seed))).toBe(false)
          expect(hitsWall(rider.v2, wallsOfSeed(seed))).toBe(false)
          expect(rider.kicked).toBe(false)
        }
        const v1Sum = record.riders.reduce((acc, rider) => acc + rider.v1.fare, 0)
        const v2Sum = record.riders.reduce((acc, rider) => acc + rider.v2.fare, 0)
        expect(v2Sum).toBe(v1Sum)
      })
    }
  }
})
