import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../src/data.ts'
import { usernameForRider, runMatch } from '../src/engine/match.ts'
import { snapshotRoutePage, type MatchJoinBody } from '../src/engine/routePage.ts'
import type { RiderDemand, RiderId } from '../src/types.ts'
import { flushHold, joinMatch, readMatch, openMatchStore, type MatchStore } from './matchStore.ts'
import { seedMatch } from './matchStore.testUtil.ts'

function pageFromDemand(demand: RiderDemand) {
  return snapshotRoutePage({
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
  })
}

function joinBody(id: RiderId): MatchJoinBody {
  const demand = cloneHsinchuRider(id)
  return { username: usernameForRider(id), demand, routePage: pageFromDemand(demand) }
}

describe('matchStore 滿員與再加入', () => {
  let store: MatchStore

  beforeEach(() => {
    store = openMatchStore(':memory:')
  })

  afterEach(() => {
    store.close()
  })

  it('collecting 已有 A/B/C/D 時 flush 先成交，團員再 join 開新團', async () => {
    const lastJoinAt = '2026-09-20T00:00:00.000Z'
    seedMatch(store, ({
        id: 'current',
        status: 'collecting',
        adopted: 'solo',
        joins: [joinBody('A'), joinBody('B'), joinBody('C'), joinBody('D')],
        riders: [],
        sharePlan: null,
        lastJoinAt,
      }),
    )
    const flushed = await flushHold(store)
    expect(['settled', 'solo']).toContain(flushed.status)
    expect(flushed.riders).toHaveLength(4)
    expect(readMatch(store).status).toBe(flushed.status)
    const again = await joinMatch(store, joinBody('D'), { nowMs: Date.parse(lastJoinAt) })
    expect(again.status).toBe('collecting')
    expect(again.joins).toHaveLength(1)
    expect(again.joins[0]?.username).toBe('Maggie')
    expect(again.riders).toEqual([])
  })

  it('已成交團員再 join 開新團，不報 match_full', async () => {
    const four = runMatch(
      (['A', 'B', 'C', 'D'] as const).map((id) => ({
        username: usernameForRider(id),
        demand: cloneHsinchuRider(id),
        routePage: pageFromDemand(cloneHsinchuRider(id)),
      })),
    )
    seedMatch(store, (four))
    const again = await joinMatch(store, joinBody('A'), { nowMs: Date.parse('2026-09-20T00:00:00.000Z') })
    expect(again.status).toBe('collecting')
    expect(again.joins).toHaveLength(1)
    expect(again.joins[0]?.username).toBe('Yu')
    expect(again.riders).toEqual([])
  })
})
