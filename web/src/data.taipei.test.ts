import { describe, expect, it } from 'vitest'
import { PLACES, cloneRider } from './data'
import { haversineKm } from './engine/corridor'
import { runMatch, usernameForRider, type MatchSeed } from './engine/match'
import { parseDemand } from './engine/parse'
import { snapshotRoutePage } from './engine/routePage'
import { planShareRoute } from './engine/shareRoute'

// demo 帳號預設是「住在台北、新北不同地方的人一起去桃園機場」。用接近真實的獨乘路線
// （道路 = 直線 × 1.3；市區時速 22 km，超過 15 km 的長程走高速公路算時速 45 km）確認 demo 能成團。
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
      soloDurationMin: Math.round((km / (km > 15 ? 45 : 22)) * 60),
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
  it('Yu、Lin、Isa、Maggie 的上下車點', () => {
    expect(['A', 'B', 'C', 'D'].map((id) => cloneRider(id as 'A').origin?.name)).toEqual([
      '國立臺北教育大學',
      '國北教大實小',
      '西門町商圈',
      '板橋車站',
    ])
    expect(['A', 'B', 'C', 'D'].map((id) => cloneRider(id as 'A').destination?.name)).toEqual([
      '桃園機場第二航廈',
      '桃園機場第二航廈',
      '桃園機場第二航廈',
      '桃園機場第二航廈',
    ])
  })

  it('「我最在意」：Yu 準時、Lin 少走路、Isa 少走路、Maggie 少繞路；備註不重複上面選過的', () => {
    expect(['A', 'B', 'C', 'D'].map((id) => parseDemand(cloneRider(id as 'A')).priority)).toEqual([
      'time',
      'walk',
      'walk',
      'direct',
    ])
    for (const id of ['A', 'B', 'C', 'D'] as const) {
      const { rawText, origin, destination } = cloneRider(id)
      expect(rawText).not.toContain(origin!.name)
      expect(rawText).not.toContain(destination!.name)
    }
  })

  it('去機場：Yu、Lin、Isa 任兩人與三人都能共乘，用台北的費率，每人都比自己搭便宜', () => {
    for (const ids of [['A', 'B', 'C'], ['A', 'B'], ['A', 'C'], ['B', 'C']] as const) {
      const record = runMatch(ids.map(seedFrom), DAY)
      expect(record.status).toBe('settled')
      expect(record.riders.every((rider) => rider.outcome === 'share')).toBe(true)
      expect(record.trip?.tariffId).toBe('taipei')
      for (const rider of record.riders) expect(rider.finalFare).toBeLessThan(rider.v1.soloFare)
    }
  })

  it('v1：Yu 和 Lin 走到同一個集合點上車，Isa 在西門町門口上車', () => {
    const record = runMatch((['A', 'B', 'C'] as const).map(seedFrom), DAY)
    const v1 = planShareRoute(
      record.riders.map((rider) => ({
        riderId: rider.riderId,
        pickup: rider.routePage.pickup,
        dropoff: rider.routePage.dropoff,
        originCircle: rider.routePage.originCircle,
        destCircle: rider.routePage.destCircle,
        maxWalkMin: rider.routePage.maxWalkMin,
      })),
    )!.byRider
    expect(v1.A!.board).toEqual(v1.B!.board)
    expect(v1.A!.walkMin).toBeGreaterThan(0)
    expect(v1.C!.board).toMatchObject({ lat: PLACES.ximending.lat, lng: PLACES.ximending.lng })
    expect(v1.C!.walkMin).toBe(0)
  })

  it('v2：Lin 要少走路，改到門口接、多付一點；Yu 也改在自己門口上車；三人都投 v2', () => {
    const record = runMatch((['A', 'B', 'C'] as const).map(seedFrom), DAY)
    expect(record.adopted).toBe('v2')
    const [yu, lin, isa] = record.riders
    expect(lin!.pitchUnused).toBe(false)
    expect(lin!.v2.walkMin).toBe(0)
    expect(lin!.v2.fare).toBeGreaterThan(lin!.v1.fare)
    expect(yu!.v2.walkMin).toBe(0)
    expect(yu!.v2.fare).toBeLessThan(yu!.v1.fare)
    expect(isa!.v2.fare).toBeLessThan(isa!.v1.fare)
    for (const rider of record.riders) expect(rider.scoreV2).toBeGreaterThan(rider.scoreV1)
    const plan = record.sharePlan!.byRider
    expect(plan.A!.board).toMatchObject({ lat: PLACES.ntue.lat, lng: PLACES.ntue.lng })
    expect(plan.B!.board).toMatchObject({ lat: PLACES.ntueKids.lat, lng: PLACES.ntueKids.lng })
    // 共乘的人付的加起來等於整趟車資。
    expect(record.riders.reduce((acc, rider) => acc + rider.finalFare, 0)).toBe(record.trip?.meter)
  })

  it('Yu、Lin 兩人行李 2 件叫一般計程車；Yu、Lin、Isa 三人行李 4 件自動改叫大車', () => {
    expect(runMatch((['A', 'B'] as const).map(seedFrom), DAY).trip?.vehicle).toBe('standard')
    const three = runMatch((['A', 'B', 'C'] as const).map(seedFrom), DAY)
    expect(three.trip?.vehicle).toBe('large')
    expect(three.riders.every((rider) => rider.outcome === 'share')).toBe(true)
  })

})

it('去機場一趟自己搭約 NT$1000 上下，三人坐大車每人付不到一半', () => {
  const record = runMatch((['A', 'B', 'C'] as const).map(seedFrom), DAY)
  for (const rider of record.riders) {
    expect(rider.v1.soloFare).toBeGreaterThan(900)
    expect(rider.finalFare).toBeLessThan(rider.v1.soloFare / 2)
  }
})
