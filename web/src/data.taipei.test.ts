import { describe, expect, it } from 'vitest'
import { cloneRider } from './data'
import { haversineKm } from './engine/corridor'
import { runMatch, usernameForRider, type MatchSeed } from './engine/match'
import { parseDemand } from './engine/parse'
import { snapshotRoutePage } from './engine/routePage'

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
      '臺北車站',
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

  it('「我最在意」：Yu 準時、Lin 便宜、Isa 少走路、Maggie 少繞路；備註不重複上面選過的', () => {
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

  it('去機場：任兩人都能共乘，用台北的費率，每人都比自己搭便宜', () => {
    for (const ids of [['A', 'B'], ['A', 'C'], ['B', 'C'], ['A', 'D'], ['B', 'D'], ['C', 'D']] as const) {
      const record = runMatch(ids.map(seedFrom), DAY)
      expect(record.status).toBe('settled')
      expect(record.riders.every((rider) => rider.outcome === 'share')).toBe(true)
      expect(record.trip?.tariffId).toBe('taipei')
      for (const rider of record.riders) expect(rider.finalFare).toBeLessThan(rider.v1.soloFare)
    }
  })

  it('出發點分散：車子到每個人門口接，上車不用走路', () => {
    const record = runMatch((['A', 'B', 'C'] as const).map(seedFrom), DAY)
    for (const rider of record.riders) {
      expect(record.sharePlan?.byRider[rider.riderId]?.board).toMatchObject({
        lat: rider.routePage.pickup.lat,
        lng: rider.routePage.pickup.lng,
      })
    }
  })

  it('兩人行李 2 件叫一般計程車；Yu、Lin、Isa 三人行李 3 件自動改叫大車', () => {
    expect(runMatch((['A', 'B'] as const).map(seedFrom), DAY).trip?.vehicle).toBe('standard')
    const three = runMatch((['A', 'B', 'C'] as const).map(seedFrom), DAY)
    expect(three.trip?.vehicle).toBe('large')
    expect(three.riders.every((rider) => rider.outcome === 'share')).toBe(true)
  })

  it('四人行李 5 件超過大車的 4 件：最後加入的 Maggie 改自己搭', () => {
    const record = runMatch((['A', 'B', 'C', 'D'] as const).map(seedFrom), DAY)
    expect(record.trip?.vehicle).toBe('large')
    expect(record.riders.find((rider) => rider.username === 'Maggie')?.outcome).toBe('solo')
    expect(record.riders.filter((rider) => rider.outcome === 'share')).toHaveLength(3)
  })
})

it('去機場一趟自己搭約 NT$1000 上下，三人坐大車每人付不到一半', () => {
  const record = runMatch((['A', 'B', 'C'] as const).map(seedFrom), DAY)
  for (const rider of record.riders) {
    expect(rider.v1.soloFare).toBeGreaterThan(900)
    expect(rider.finalFare).toBeLessThan(rider.v1.soloFare / 2)
  }
})
