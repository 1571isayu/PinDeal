import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../src/data.ts'
import { usernameForRider } from '../src/engine/match.ts'
import { snapshotRoutePage, type MatchJoinBody } from '../src/engine/routePage.ts'
import type { RiderId } from '../src/types.ts'
import {
  emptyMatch,
  joinMatch,
  openMatchStore,
  readMatch,
  readMatchById,
  readMatchFor,
  writeMatch,
  type MatchStore,
} from './matchStore.ts'

const T0 = Date.parse('2026-12-03T00:00:00.000Z')

function joinBody(id: RiderId, username = usernameForRider(id)): MatchJoinBody {
  const demand = cloneHsinchuRider(id)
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

function count(store: MatchStore): number {
  return (store.prepare('SELECT COUNT(*) AS n FROM matches').get() as { n: number }).n
}

let store: MatchStore

beforeEach(() => {
  store = openMatchStore(':memory:')
})

afterEach(() => {
  store.close()
})

describe('writeMatch', () => {
  it('新的團（id 為空）新增一列並拿到 id', () => {
    const saved = writeMatch(store, { ...emptyMatch(), joins: [joinBody('A')] })
    expect(saved.id).not.toBe('')
    expect(count(store)).toBe(1)
  })

  it('同一個 id 再寫一次是更新，不會多一列', () => {
    const saved = writeMatch(store, { ...emptyMatch(), joins: [joinBody('A')] })
    writeMatch(store, { ...saved, joins: [joinBody('A'), joinBody('B')] })
    expect(count(store)).toBe(1)
    expect(readMatchById(store, saved.id)?.joins).toHaveLength(2)
  })

  it('團員名單跟著更新，大小寫不分', () => {
    const saved = writeMatch(store, { ...emptyMatch(), joins: [joinBody('A')] })
    expect(readMatchFor(store, 'yu')?.id).toBe(saved.id)
    writeMatch(store, { ...saved, joins: [joinBody('B')] })
    expect(readMatchFor(store, 'Yu')).toBeNull()
  })
})

describe('很多團同時存在', () => {
  async function settleFour(nowMs: number) {
    let record = readMatch(store)
    for (const id of ['A', 'B', 'C', 'D'] as const) record = await joinMatch(store, joinBody(id), { nowMs })
    return record
  }

  it('沒加入過的人找不到團', () => {
    expect(readMatchFor(store, 'nobody')).toBeNull()
  })

  it('最新的團成交後，下一個人開新的一團，舊的團保留', async () => {
    const first = await settleFour(T0)
    expect(first.status).toBe('settled')
    const next = await joinMatch(store, joinBody('A', 'mia_01'), { nowMs: T0 + 1000 })
    expect(next.status).toBe('collecting')
    expect(next.id).not.toBe(first.id)
    expect(count(store)).toBe(2)
    expect(readMatchById(store, first.id)?.status).toBe('settled')
  })

  it('每個人找到的是自己所在的團', async () => {
    const first = await settleFour(T0)
    const next = await joinMatch(store, joinBody('B', 'mia_01'), { nowMs: T0 + 1000 })
    expect(readMatchFor(store, 'Chiang')?.id).toBe(first.id)
    expect(readMatchFor(store, 'mia_01')?.id).toBe(next.id)
  })

  it('同一個人加入新的團後，找到的是最新那一團', async () => {
    await settleFour(T0)
    const again = await joinMatch(store, joinBody('A'), { nowMs: T0 + 1000 })
    expect(readMatchFor(store, 'Yu')?.id).toBe(again.id)
  })

  it('第一團成交、第二團收人，各自不影響', async () => {
    const first = await settleFour(T0)
    await joinMatch(store, joinBody('A', 'mia_01'), { nowMs: T0 + 1000 })
    await joinMatch(store, joinBody('B', 'kai_02'), { nowMs: T0 + 2000 })
    expect(readMatch(store).joins.map((join) => join.username)).toEqual(['mia_01', 'kai_02'])
    expect(readMatchById(store, first.id)?.riders).toHaveLength(4)
  })
})
