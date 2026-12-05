import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { blankDemand } from '../src/data.ts'
import { snapshotRoutePage, type MatchJoinBody } from '../src/engine/routePage.ts'
import type { Place, Priority } from '../src/types.ts'
import { emptyMatch, openMatchStore, pickGroup, writeMatch, type MatchStore } from './matchStore.ts'

const T0 = Date.parse('2026-12-03T00:00:00.000Z')
const P: Place = { id: 'p', name: 'p', address: '', lat: 24.8017, lng: 120.9716 }
const D: Place = { id: 'd', name: 'd', address: '', lat: 24.7955, lng: 120.9924 }

function rider(username: string, priority: Priority | null, pickup: Place = P): MatchJoinBody {
  const demand = { ...blankDemand(username), origin: pickup, destination: D, maxWalkMin: 10, priority }
  return {
    username,
    demand,
    routePage: snapshotRoutePage({
      pickup,
      dropoff: D,
      soloDurationMin: 12,
      soloDistanceKm: 2.4,
      extraTimeMin: demand.maxDetourMin,
      maxWalkMin: 10,
      bags: 0,
      accessible: false,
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

describe('pickGroup：最在意相同的人優先湊在一起', () => {
  it('兩團都合得來時，選「最在意」跟自己一樣的團', () => {
    const cheap = seedGroup(store, [rider('a', 'price')])
    const rush = seedGroup(store, [rider('b', 'time')])
    expect(pickGroup([cheap, rush], rider('mia', 'time'))?.id).toBe(rush.id)
    expect(pickGroup([cheap, rush], rider('leo', 'price'))?.id).toBe(cheap.id)
  })

  it('一樣的人越多越優先', () => {
    const one = seedGroup(store, [rider('a', 'time'), rider('b', 'price')])
    const two = seedGroup(store, [rider('c', 'time'), rider('d', 'time')])
    expect(pickGroup([one, two], rider('mia', 'time'))?.id).toBe(two.id)
  })

  it('沒有特別的人：照原本的規則選走路最少的團', () => {
    const far = seedGroup(store, [rider('a', 'time', { ...P, id: 'far', lat: 24.8, lng: 120.97 })])
    const near = seedGroup(store, [rider('b', 'price', { ...P, id: 'near', lat: 24.8058, lng: 120.97 })])
    const mia = rider('mia', null, { ...P, id: 'mia', lat: 24.8056, lng: 120.97 })
    expect(pickGroup([far, near], mia)?.id).toBe(near.id)
  })

  it('最在意相同但合不來（例如車子放不下）的團不選', () => {
    const full = seedGroup(store, [rider('a', 'time'), rider('b', 'time'), rider('c', 'time'), rider('d', 'time')])
    const other = seedGroup(store, [rider('e', 'price')])
    expect(pickGroup([full, other], rider('mia', 'time'))?.id).toBe(other.id)
  })
})
