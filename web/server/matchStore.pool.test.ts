import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { blankDemand } from '../src/data.ts'
import { snapshotRoutePage, type MatchJoinBody } from '../src/engine/routePage.ts'
import type { Place } from '../src/types.ts'
import { haversineKm } from '../src/engine/corridor.ts'
import {
  collectingGroups,
  emptyMatch,
  flushHold,
  joinMatch,
  openMatchStore,
  pickGroup,
  readMatchById,
  readMatchFor,
  writeMatch,
  type MatchStore,
} from './matchStore.ts'

const T0 = Date.parse('2026-12-03T00:00:00.000Z')

function place(id: string, lat: number, lng: number): Place {
  return { id, name: id, address: '', lat, lng }
}

// 新竹與台北各一條路線。兩地相距很遠，步行圈不可能有交集。
const HSINCHU_P = place('hc-p', 24.8017, 120.9716)
const HSINCHU_D = place('hc-d', 24.7955, 120.9924)
const TAIPEI_P = place('tp-p', 25.0478, 121.517)
const TAIPEI_D = place('tp-d', 25.0330, 121.5654)

function rider(username: string, pickup: Place, dropoff: Place, maxWalkMin = 10): MatchJoinBody {
  const demand = { ...blankDemand(username), origin: pickup, destination: dropoff, maxWalkMin }
  return {
    username,
    demand,
    routePage: snapshotRoutePage({
      pickup,
      dropoff,
      // 獨乘路線照兩點距離估（道路 = 直線 × 1.3，時速 22 km）。
      soloDurationMin: Math.max(1, Math.round(((haversineKm(pickup, dropoff) * 1.3) / 22) * 60)),
      soloDistanceKm: Number((haversineKm(pickup, dropoff) * 1.3).toFixed(1)),
      extraTimeMin: demand.maxDetourMin,
      maxWalkMin,
      bags: 0,
      accessible: false,
      extraPay: false,
      notes: '',
    }),
  }
}

// 直接建立一個收人中的團（不經配對池），用來準備「已經有好幾團在等」的情況。
function seedGroup(store: MatchStore, joins: MatchJoinBody[], lastJoinMs = T0) {
  return writeMatch(store, { ...emptyMatch(), joins, lastJoinAt: new Date(lastJoinMs).toISOString() }, lastJoinMs)
}

let store: MatchStore

beforeEach(() => {
  store = openMatchStore(':memory:')
})

afterEach(() => {
  store.close()
})

describe('pickGroup 淺層', () => {
  it('沒有團時回 null', () => {
    expect(pickGroup([], rider('mia', HSINCHU_P, HSINCHU_D))).toBeNull()
  })

  it('步行圈沒有交集的團不選', () => {
    const taipei = seedGroup(store, [rider('a', TAIPEI_P, TAIPEI_D)])
    expect(pickGroup([taipei], rider('mia', HSINCHU_P, HSINCHU_D))).toBeNull()
  })

  it('滿 4 人或空的團不選', () => {
    const four = seedGroup(store, ['a', 'b', 'c', 'd'].map((name) => rider(name, HSINCHU_P, HSINCHU_D)))
    const empty = { ...seedGroup(store, [rider('x', HSINCHU_P, HSINCHU_D)]), joins: [] }
    expect(pickGroup([four, empty], rider('mia', HSINCHU_P, HSINCHU_D))).toBeNull()
  })
})

describe('pickGroup 選走路最少的團', () => {
  it('兩團都能加入時，選此人走路比較少的那團', () => {
    // 兩團的上車點相距約 670 m。新的人就站在第二團旁邊。
    const far = seedGroup(store, [rider('a', place('g1', 24.8, 120.97), HSINCHU_D, 20)])
    const near = seedGroup(store, [rider('b', place('g2', 24.806, 120.97), HSINCHU_D, 20)])
    const picked = pickGroup([far, near], rider('mia', place('m', 24.8058, 120.97), HSINCHU_D, 20))
    expect(picked?.id).toBe(near.id)
  })

  it('走路一樣少時，選先開的團', () => {
    const first = seedGroup(store, [rider('a', HSINCHU_P, HSINCHU_D)])
    const second = seedGroup(store, [rider('b', HSINCHU_P, HSINCHU_D)])
    expect(pickGroup([first, second], rider('mia', HSINCHU_P, HSINCHU_D))?.id).toBe(first.id)
  })
})

describe('joinMatch 配對池', () => {
  it('方向不同的人各自開團，同方向的人湊在一起', async () => {
    await joinMatch(store, rider('hc1', HSINCHU_P, HSINCHU_D), { nowMs: T0 })
    await joinMatch(store, rider('tp1', TAIPEI_P, TAIPEI_D), { nowMs: T0 + 500 })
    await joinMatch(store, rider('hc2', HSINCHU_P, HSINCHU_D), { nowMs: T0 + 1000 })
    await joinMatch(store, rider('tp2', TAIPEI_P, TAIPEI_D), { nowMs: T0 + 1500 })
    const groups = collectingGroups(store).map((group) => group.joins.map((join) => join.username))
    expect(groups).toEqual([
      ['hc1', 'hc2'],
      ['tp1', 'tp2'],
    ])
  })

  it('加入時選走路最少的團', async () => {
    const far = seedGroup(store, [rider('a', place('g1', 24.8, 120.97), HSINCHU_D, 20)])
    const near = seedGroup(store, [rider('b', place('g2', 24.806, 120.97), HSINCHU_D, 20)])
    const record = await joinMatch(store, rider('mia', place('m', 24.8058, 120.97), HSINCHU_D, 20), { nowMs: T0 + 1000 })
    expect(record.id).toBe(near.id)
    expect(readMatchById(store, far.id)?.joins).toHaveLength(1)
  })

  it('每一團各自計時：先到期的團先成交，另一團繼續等', async () => {
    await joinMatch(store, rider('hc1', HSINCHU_P, HSINCHU_D), { nowMs: T0 })
    await joinMatch(store, rider('hc2', HSINCHU_P, HSINCHU_D), { nowMs: T0 + 500 })
    await joinMatch(store, rider('tp1', TAIPEI_P, TAIPEI_D), { nowMs: T0 + 60_000 })
    // 一般帳號從開團起最多等 3 分鐘。新竹團 T0 開團，台北團 T0+1 分鐘開團。
    await flushHold(store, { nowMs: T0 + 180_000 })
    expect(readMatchFor(store, 'hc1')?.status).toBe('settled')
    expect(readMatchFor(store, 'tp1')?.status).toBe('collecting')
    await flushHold(store, { nowMs: T0 + 240_000 })
    expect(readMatchFor(store, 'tp1')?.status).toBe('solo')
  })

  it('第 4 人加入的團立刻成交，其他團不受影響', async () => {
    await joinMatch(store, rider('tp1', TAIPEI_P, TAIPEI_D), { nowMs: T0 })
    for (const [index, name] of ['a', 'b', 'c', 'd'].entries()) {
      await joinMatch(store, rider(name, HSINCHU_P, HSINCHU_D), { nowMs: T0 + 100 * (index + 1) })
    }
    expect(readMatchFor(store, 'd')?.status).toBe('settled')
    expect(readMatchFor(store, 'd')?.riders).toHaveLength(4)
    expect(readMatchFor(store, 'tp1')?.status).toBe('collecting')
  })
})

describe('joinMatch 收人中重送設定', () => {
  it('設定仍合得來：留在原團，等待時間不重設', async () => {
    const first = await joinMatch(store, rider('a', HSINCHU_P, HSINCHU_D), { nowMs: T0 })
    await joinMatch(store, rider('b', HSINCHU_P, HSINCHU_D), { nowMs: T0 + 1000 })
    const again = await joinMatch(store, rider('a', HSINCHU_P, HSINCHU_D, 12), { nowMs: T0 + 2000 })
    expect(again.id).toBe(first.id)
    expect(again.joins.map((join) => join.username)).toEqual(['a', 'b'])
    expect(again.lastJoinAt).toBe(new Date(T0 + 1000).toISOString())
  })

  it('設定改成別的方向：離開原團，去合得來的團', async () => {
    const hsinchu = await joinMatch(store, rider('a', HSINCHU_P, HSINCHU_D), { nowMs: T0 })
    await joinMatch(store, rider('b', HSINCHU_P, HSINCHU_D), { nowMs: T0 + 500 })
    const taipei = await joinMatch(store, rider('tp', TAIPEI_P, TAIPEI_D), { nowMs: T0 + 1000 })
    const moved = await joinMatch(store, rider('a', TAIPEI_P, TAIPEI_D), { nowMs: T0 + 1500 })
    expect(moved.id).toBe(taipei.id)
    expect(readMatchById(store, hsinchu.id)?.joins.map((join) => join.username)).toEqual(['b'])
  })

  it('一個人的團，他改方向後原團刪掉', async () => {
    const alone = await joinMatch(store, rider('a', HSINCHU_P, HSINCHU_D), { nowMs: T0 })
    await joinMatch(store, rider('b', HSINCHU_P, HSINCHU_D), { nowMs: T0 + 500 })
    await joinMatch(store, rider('b', TAIPEI_P, TAIPEI_D), { nowMs: T0 + 1000 })
    expect(readMatchById(store, alone.id)?.joins.map((join) => join.username)).toEqual(['a'])
    // b 離開後只剩 a；a 也改方向，原團沒人了。
    const moved = await joinMatch(store, rider('a', TAIPEI_P, TAIPEI_D), { nowMs: T0 + 1500 })
    expect(readMatchById(store, alone.id)).toBeNull()
    expect(moved.joins.map((join) => join.username)).toEqual(['b', 'a'])
  })
})
