import { describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../data'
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
    // 第一人多付 8 元，第二人少付 8 元，沒有差額可分回。
    const v1 = [slice({ fare: 195 }), slice({ fare: 120 })]
    const { slices, held } = v2WithinWalls(v1, [TIME, PRICE], [walls(), walls()])
    expect(held[0]).toBe(true)
    expect(slices[0]?.fare).toBe(195)
  })

  it('差額分回後仍撞牆時，不採用另一份會動車資的 pitch', () => {
    // 第一人要便宜 8 元。差額依比例分回，第二人多付。第二人原本已接近獨乘價，所以撞牆。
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

describe('v2WithinWalls 差額依比例分回', () => {
  it('願意多付的人不會因為排在最後而少付', () => {
    // A 要準時、願意多付。B 的 pitch 會撞牆，不採用。C 要少走路、願意多付。
    const v1 = [slice({ fare: 112 }), slice({ fare: 112, walkMin: 1 }), slice({ fare: 111 })]
    const { slices, held } = v2WithinWalls(
      v1,
      [TIME, PRICE, COMFORT],
      [walls(), walls({ maxWalkMin: 1 }), walls()],
    )
    expect(held).toEqual([false, true, false])
    expect(fareSum(slices)).toBe(335)
    expect(slices.map((item) => item.fare)).toEqual([114, 107, 114])
    // 要了東西的人比 v1 多付，讓出空間的人比 v1 少付。
    expect(slices[0]!.fare).toBeGreaterThan(112)
    expect(slices[2]!.fare).toBeGreaterThan(111)
    expect(slices[1]!.fare).toBeLessThan(112)
  })

  it('排序改變時，每個人的車資不變', () => {
    const v1 = [slice({ fare: 150 }), slice({ fare: 120 }), slice({ fare: 90 })]
    const pitches = [TIME, PRICE, COMFORT]
    const forward = v2WithinWalls(v1, pitches, [walls(), walls(), walls()]).slices.map((item) => item.fare)
    const backward = v2WithinWalls([...v1].reverse(), [...pitches].reverse(), [walls(), walls(), walls()])
      .slices.map((item) => item.fare)
      .reverse()
    expect(backward).toEqual(forward)
  })
})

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
        const v1Sum = sharing.reduce((acc, rider) => acc + rider.v1.fare, 0)
        const v2Sum = sharing.reduce((acc, rider) => acc + rider.v2.fare, 0)
        expect(v2Sum).toBe(v1Sum)
      })
    }
  }
})
