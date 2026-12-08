import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { blankDemand } from '../src/data.ts'
import { snapshotRoutePage, type MatchJoinBody } from '../src/engine/routePage.ts'
import type { Place } from '../src/types.ts'
import { collectingGroups, emptyMatch, joinMatch, openMatchStore, pickGroup, writeMatch, type MatchStore } from './matchStore.ts'

const T0 = Date.parse('2026-12-03T00:00:00.000Z')
const P: Place = { id: 'p', name: 'p', address: '', lat: 24.8017, lng: 120.9716 }
const D: Place = { id: 'd', name: 'd', address: '', lat: 24.7955, lng: 120.9924 }

function rider(username: string, bags: number, accessible = false): MatchJoinBody {
  const demand = { ...blankDemand(username), origin: P, destination: D, maxWalkMin: 10 }
  return {
    username,
    demand,
    routePage: snapshotRoutePage({
      pickup: P,
      dropoff: D,
      soloDurationMin: 12,
      soloDistanceKm: 2.4,
      extraTimeMin: demand.maxDetourMin,
      maxWalkMin: 10,
      bags,
      accessible,
      extraPay: false,
      notes: '',
    }),
  }
}

function seedGroup(store: MatchStore, joins: MatchJoinBody[]) {
  return writeMatch(store, { ...emptyMatch(), joins, lastJoinAt: new Date(T0).toISOString() }, T0)
}

let store: MatchStore

beforeEach(() => {
  store = openMatchStore(':memory:')
})

afterEach(() => {
  store.close()
})

describe('pickGroup 車子放不下的團不選', () => {
  it('行李加起來超過 4 件（大車也放不下）不選', () => {
    const full = seedGroup(store, [rider('a', 2), rider('b', 2)])
    expect(pickGroup([full], rider('mia', 1))).toBeNull()
    expect(pickGroup([full], rider('mia', 0))?.id).toBe(full.id)
  })

  it('已經有人要輪椅位，第二位要輪椅位的人不選', () => {
    const group = seedGroup(store, [rider('a', 0, true)])
    expect(pickGroup([group], rider('mia', 0, true))).toBeNull()
  })

  it('跳過放不下的團，選放得下的團', () => {
    const full = seedGroup(store, [rider('a', 4)])
    const room = seedGroup(store, [rider('b', 0)])
    expect(pickGroup([full, room], rider('mia', 1))?.id).toBe(room.id)
  })
})

describe('joinMatch 車子條件', () => {
  it('放不下的人自己開一團等別人', async () => {
    await joinMatch(store, rider('a', 4), { nowMs: T0 })
    await joinMatch(store, rider('b', 1), { nowMs: T0 + 1000 })
    const groups = collectingGroups(store)
    expect(groups).toHaveLength(2)
    expect(groups.map((group) => group.joins.length)).toEqual([1, 1])
  })

  it('改設定後行李放不下：離開原團', async () => {
    await joinMatch(store, rider('a', 2), { nowMs: T0 })
    await joinMatch(store, rider('b', 2), { nowMs: T0 + 1000 })
    expect(collectingGroups(store)).toHaveLength(1)
    await joinMatch(store, rider('b', 3), { nowMs: T0 + 2000 })
    expect(collectingGroups(store).map((group) => group.joins.length)).toEqual([1, 1])
  })
})
