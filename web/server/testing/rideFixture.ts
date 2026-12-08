import { cloneHsinchuRider as cloneRider } from '../../src/data.ts'
import { runMatch, usernameForRider, type MatchRecord, type MatchSeed } from '../../src/engine/match.ts'
import { snapshotRoutePage } from '../../src/engine/routePage.ts'
import { openMatchStore, writeMatch, type MatchStore } from '../matchStore.ts'
import { openRides } from '../rideStore.ts'

// 叫車測試共用：開一個記憶體資料庫，寫入一團已成交的共乘。
export const T0 = Date.parse('2026-12-05T06:00:00.000Z')

export function seedFrom(id: 'A' | 'B' | 'C' | 'D'): MatchSeed {
  const demand = cloneRider(id)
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

export function openTestStore(): MatchStore {
  const store = openMatchStore(':memory:')
  openRides(store)
  return store
}

// Yu、Lin、Maggie 三人共乘（一般團，照實際時間）。
export function settledShare(
  store: MatchStore,
  ids: ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'D'],
  nowMs = T0,
): MatchRecord {
  const record = runMatch(ids.map(seedFrom), nowMs)
  return writeMatch(store, { ...record, id: '', holdMode: 'real' }, nowMs)
}

export const MIN = 60_000
