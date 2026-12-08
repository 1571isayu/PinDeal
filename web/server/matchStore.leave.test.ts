import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { blankDemand, cloneHsinchuRider } from '../src/data.ts'
import { HOLD_IDLE_MS, HOLD_MAX_WAIT_MS } from '../src/engine/hold.ts'
import { usernameForRider } from '../src/engine/match.ts'
import { snapshotRoutePage, type MatchJoinBody } from '../src/engine/routePage.ts'
import type { RiderDemand, RiderId } from '../src/types.ts'
import {
  collectingGroups,
  flushHold,
  joinMatch,
  leaveMatch,
  openMatchStore,
  readMatchById,
  readMatchFor,
  rideSolo,
  type MatchStore,
} from './matchStore.ts'

const T0 = Date.parse('2026-12-04T00:00:00.000Z')

function bodyFrom(username: string, demand: RiderDemand): MatchJoinBody {
  return {
    username,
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

// demo 帳號（用 demo 的等法）。
function demoJoin(id: RiderId): MatchJoinBody {
  return bodyFrom(usernameForRider(id), cloneHsinchuRider(id))
}

// 一般帳號：用 demo 人設的地點，但帳號不是 demo（用真實的等法）。
function realJoin(username: string, id: RiderId): MatchJoinBody {
  return bodyFrom(username, { ...blankDemand(username), ...cloneHsinchuRider(id), name: username })
}

let store: MatchStore

beforeEach(() => {
  store = openMatchStore(':memory:')
})

afterEach(() => {
  store.close()
})

describe('等待規則跟著團員', () => {
  it('全是 demo 帳號：demo 的等法', async () => {
    const record = await joinMatch(store, demoJoin('A'), { nowMs: T0 })
    expect(record.holdMode).toBe('demo')
  })

  it('有一般帳號：真實的等法，開團時間記下來', async () => {
    const record = await joinMatch(store, realJoin('mia_01', 'A'), { nowMs: T0 })
    expect(record.holdMode).toBe('real')
    expect(record.openedAt).toBe(new Date(T0).toISOString())
  })

  it('後來有人加入：開團時間不變', async () => {
    await joinMatch(store, realJoin('mia_01', 'A'), { nowMs: T0 })
    const record = await joinMatch(store, realJoin('kai_02', 'B'), { nowMs: T0 + 60_000 })
    expect(record.openedAt).toBe(new Date(T0).toISOString())
    expect(record.lastJoinAt).toBe(new Date(T0 + 60_000).toISOString())
  })

  it('一般帳號的團：開團 3 分鐘後成交，不是閒置就成交', async () => {
    await joinMatch(store, realJoin('mia_01', 'A'), { nowMs: T0 })
    await joinMatch(store, realJoin('kai_02', 'B'), { nowMs: T0 + 1000 })
    await flushHold(store, { nowMs: T0 + 10_000 })
    expect(readMatchFor(store, 'mia_01')?.status).toBe('collecting')
    await flushHold(store, { nowMs: T0 + HOLD_MAX_WAIT_MS })
    expect(readMatchFor(store, 'mia_01')?.status).toBe('settled')
  })
})

describe('leaveMatch 還在等', () => {
  it('沒有團的人取消：沒事', async () => {
    expect(await leaveMatch(store, 'nobody', { nowMs: T0 })).toBeNull()
  })

  it('離開後團裡剩下別人，等待時間不變', async () => {
    const first = await joinMatch(store, demoJoin('A'), { nowMs: T0 })
    await joinMatch(store, demoJoin('B'), { nowMs: T0 + 1000 })
    const left = await leaveMatch(store, 'Lin', { nowMs: T0 + 2000 })
    expect(left?.joins.map((join) => join.username)).toEqual(['Yu'])
    expect(left?.lastJoinAt).toBe(new Date(T0 + 1000).toISOString())
    expect(readMatchFor(store, 'Lin')).toBeNull()
    expect(left?.id).toBe(first.id)
  })

  it('團裡只有自己：整團刪掉', async () => {
    const first = await joinMatch(store, demoJoin('A'), { nowMs: T0 })
    expect(await leaveMatch(store, 'Yu', { nowMs: T0 + 1000 })).toBeNull()
    expect(readMatchById(store, first.id)).toBeNull()
    expect(collectingGroups(store)).toEqual([])
  })
})

describe('leaveMatch 已成團、還沒叫車', () => {
  async function settleFour() {
    for (const [index, id] of (['A', 'B', 'C', 'D'] as const).entries()) {
      await joinMatch(store, demoJoin(id), { nowMs: T0 + index })
    }
    return readMatchFor(store, 'Yu')!
  }

  it('拿掉此人，同一團的其他人重算', async () => {
    const before = await settleFour()
    expect(before.status).toBe('settled')
    await leaveMatch(store, 'Lin', { nowMs: T0 + 100 })
    const after = readMatchFor(store, 'Yu')!
    expect(after.id).toBe(before.id)
    expect(after.riders.map((rider) => rider.username)).not.toContain('Lin')
    expect(after.riders.filter((rider) => rider.outcome === 'share')).toHaveLength(3)
    expect(readMatchFor(store, 'Lin')).toBeNull()
  })

  it('剩 1 人時全團改成獨乘', async () => {
    await joinMatch(store, demoJoin('A'), { nowMs: T0 })
    await joinMatch(store, demoJoin('B'), { nowMs: T0 + 100 })
    await flushHold(store, { nowMs: T0 + 100 + HOLD_IDLE_MS })
    expect(readMatchFor(store, 'Yu')?.status).toBe('settled')
    await leaveMatch(store, 'Lin', { nowMs: T0 + 1000 + HOLD_IDLE_MS })
    expect(readMatchFor(store, 'Yu')?.status).toBe('solo')
  })
})

describe('rideSolo', () => {
  it('沒有團的人回 null', async () => {
    expect(await rideSolo(store, 'nobody', { nowMs: T0 })).toBeNull()
  })

  it('還在等：離開原團，馬上拿到自己的獨乘結果', async () => {
    const group = await joinMatch(store, demoJoin('A'), { nowMs: T0 })
    await joinMatch(store, demoJoin('B'), { nowMs: T0 + 500 })
    const solo = await rideSolo(store, 'Yu', { nowMs: T0 + 1000 })
    expect(solo?.status).toBe('solo')
    expect(solo?.riders.map((rider) => rider.username)).toEqual(['Yu'])
    expect(solo?.id).not.toBe(group.id)
    expect(readMatchFor(store, 'Yu')?.id).toBe(solo?.id)
    // Lin 留在原團繼續等。
    expect(readMatchById(store, group.id)?.joins.map((join) => join.username)).toEqual(['Lin'])
  })

  it('獨乘車資是自己的獨乘價', async () => {
    await joinMatch(store, demoJoin('A'), { nowMs: T0 })
    const solo = await rideSolo(store, 'Yu', { nowMs: T0 + 1000 })
    const rider = solo!.riders[0]!
    expect(rider.finalFare).toBe(rider.v1.soloFare)
  })
})
