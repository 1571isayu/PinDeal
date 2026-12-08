import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { MatchStore } from './matchStore.ts'
import { paymentsFor } from './payments.ts'
import { boardRide, confirmRide, rideViewFor } from './rideStore.ts'
import { openTestStore, settledShare, T0 } from './testing/rideFixture.ts'

let store: MatchStore

beforeEach(() => {
  store = openTestStore()
})

afterEach(() => {
  store.close()
})

describe('上車到下車', () => {
  it('上車後是 on_board；到下車時間扣款，扣的是一口價', () => {
    settledShare(store)
    for (const name of ['Yu', 'Lin', 'Maggie']) confirmRide(store, name, T0 + 1000)
    const ready = rideViewFor(store, 'Yu', T0 + 2000)!
    const pickup = Date.parse(ready.pickupAt!)
    expect(boardRide(store, 'Yu', pickup + 1000)?.status).toBe('on_board')

    const dropoff = Date.parse(ready.dropoffAt!)
    const done = rideViewFor(store, 'Yu', Math.max(dropoff, pickup + 1000) + 1000)!
    expect(done.status).toBe('done')
    expect(done.charged).toBe(ready.lockedFare)
    expect(paymentsFor(store, 'Yu')).toEqual([expect.objectContaining({ status: 'captured', amount: ready.lockedFare })])
  })

  it('每個人的上車時間依自己在路線上的位置，不早於派車', () => {
    settledShare(store)
    for (const name of ['Yu', 'Lin', 'Maggie']) confirmRide(store, name, T0 + 1000)
    for (const name of ['Yu', 'Lin', 'Maggie']) {
      const view = rideViewFor(store, name, T0 + 2000)!
      expect(Date.parse(view.pickupAt!)).toBeGreaterThan(Date.parse(view.dispatchedAt!))
      expect(Date.parse(view.dropoffAt!)).toBeGreaterThan(Date.parse(view.pickupAt!))
    }
  })

  it('下車後開新的一團，舊的叫車紀錄不會擋住新的', () => {
    settledShare(store)
    for (const name of ['Yu', 'Lin', 'Maggie']) confirmRide(store, name, T0 + 1000)
    const ready = rideViewFor(store, 'Yu', T0 + 2000)!
    boardRide(store, 'Yu', Date.parse(ready.pickupAt!) + 1000)
    const after = Date.parse(ready.dropoffAt!) + 60_000
    rideViewFor(store, 'Yu', after)
    // 新的一團（另一個時間）：Yu 看到的是新團的 unconfirmed。
    const next = settledShare(store, ['A', 'B'], after + 500)
    expect(rideViewFor(store, 'Yu', after + 1000)?.matchId).toBe(next.id)
  })
})
