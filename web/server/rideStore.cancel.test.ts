import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readMatchFor, type MatchStore } from './matchStore.ts'
import { paymentsFor } from './payments.ts'
import { boardRide, cancelRide, confirmRide, rideViewFor } from './rideStore.ts'
import { MIN, openTestStore, settledShare, T0 } from './testing/rideFixture.ts'

let store: MatchStore

beforeEach(() => {
  store = openTestStore()
})

afterEach(() => {
  store.close()
})

// 三人都確認，T0 + 3 秒派車。
function dispatchAll() {
  settledShare(store)
  confirmRide(store, 'Yu', T0 + 1000)
  confirmRide(store, 'Lin', T0 + 2000)
  confirmRide(store, 'Maggie', T0 + 3000)
}
const DISPATCHED = T0 + 3000

describe('cancelRide 取消費', () => {
  it('還沒確認就取消：不經過這裡（回 null，走原本的離開流程）', () => {
    settledShare(store)
    expect(cancelRide(store, 'Yu', T0 + 1000)).toBeNull()
  })

  it('確認後、還沒派車取消：免費，放掉授權', () => {
    settledShare(store)
    confirmRide(store, 'Yu', T0 + 1000)
    expect(cancelRide(store, 'Yu', T0 + 2000)).toEqual({ fee: 0 })
    expect(paymentsFor(store, 'Yu').map((payment) => payment.status)).toEqual(['voided'])
  })

  it('派車 3 分鐘內取消：免費', () => {
    dispatchAll()
    expect(cancelRide(store, 'Yu', DISPATCHED + 2 * MIN)).toEqual({ fee: 0 })
    expect(rideViewFor(store, 'Yu', DISPATCHED + 2 * MIN)?.status).toBe('cancelled')
  })

  it('派車超過 3 分鐘取消：收 NT$40', () => {
    dispatchAll()
    expect(cancelRide(store, 'Yu', DISPATCHED + 3 * MIN + 1000)).toEqual({ fee: 40 })
    expect(paymentsFor(store, 'Yu')).toEqual([
      expect.objectContaining({ kind: 'fare', status: 'voided' }),
      expect.objectContaining({ kind: 'cancel_fee', amount: 40 }),
    ])
    const view = rideViewFor(store, 'Yu', DISPATCHED + 3 * MIN + 2000)
    expect(view?.status).toBe('cancelled')
    expect(view?.fee).toBe(40)
  })

  it('已上車不能取消', () => {
    dispatchAll()
    const pickup = Date.parse(rideViewFor(store, 'Yu', DISPATCHED)!.pickupAt!)
    boardRide(store, 'Yu', pickup + 1000)
    expect(cancelRide(store, 'Yu', pickup + 2000)).toBe('on_board')
  })
})

describe('有人取消後，其他人照常出發', () => {
  it('同一台車繼續；其他人付的錢不超過確認時的價錢', () => {
    dispatchAll()
    const before = rideViewFor(store, 'Lin', DISPATCHED)!
    cancelRide(store, 'Yu', DISPATCHED + MIN)
    const after = rideViewFor(store, 'Lin', DISPATCHED + MIN + 1000)!
    expect(after.taxi).toEqual(before.taxi)
    expect(after.status).toBe('dispatched')
    expect(after.payable).toBeLessThanOrEqual(before.lockedFare!)
    expect(readMatchFor(store, 'Lin')?.riders.map((rider) => rider.username)).not.toContain('Yu')
  })
})

describe('沒出現', () => {
  it('車到後 3 分鐘沒上車：算沒出現，收 NT$40，其他人照常', () => {
    dispatchAll()
    const pickup = Date.parse(rideViewFor(store, 'Yu', DISPATCHED)!.pickupAt!)
    expect(rideViewFor(store, 'Yu', pickup + 1000)?.status).toBe('arrived')
    // Lin 可能跟 Yu 在同一個集合點上車：Lin 車到了就上車。
    const linPickup = Date.parse(rideViewFor(store, 'Lin', DISPATCHED)!.pickupAt!)
    if (linPickup <= pickup + 3 * MIN) boardRide(store, 'Lin', linPickup + 1000)
    const view = rideViewFor(store, 'Yu', pickup + 3 * MIN + 1)
    expect(view?.status).toBe('no_show')
    expect(view?.fee).toBe(40)
    expect(rideViewFor(store, 'Lin', pickup + 3 * MIN + 2)?.status).not.toBe('no_show')
  })

  it('車還沒到不能上車', () => {
    dispatchAll()
    expect(boardRide(store, 'Yu', DISPATCHED + 1000)?.status).toBe('dispatched')
  })
})
