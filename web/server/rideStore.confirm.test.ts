import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readMatchFor, type MatchStore } from './matchStore.ts'
import { paymentsFor } from './payments.ts'
import { confirmRide, rideViewFor } from './rideStore.ts'
import { MIN, openTestStore, settledShare, T0 } from './testing/rideFixture.ts'

let store: MatchStore

beforeEach(() => {
  store = openTestStore()
})

afterEach(() => {
  store.close()
})

describe('成交後還沒確認', () => {
  it('狀態是 unconfirmed，看得到要付的錢與 1 分鐘確認期限', () => {
    const record = settledShare(store)
    const yu = record.riders.find((rider) => rider.username === 'Yu')!
    const view = rideViewFor(store, 'Yu', T0 + 1000)
    expect(view?.status).toBe('unconfirmed')
    expect(view?.payable).toBe(yu.finalFare)
    expect(view?.confirmDeadline).toBe(new Date(T0 + MIN).toISOString())
    expect(view?.waitingFor).toBe(2)
  })

  it('沒有加入任何團時回 null', () => {
    expect(rideViewFor(store, 'Nobody', T0)).toBeNull()
  })
})

describe('confirmRide 鎖定一口價', () => {
  it('確認後鎖定價錢、授權付款，等其他人', () => {
    const record = settledShare(store)
    const yu = record.riders.find((rider) => rider.username === 'Yu')!
    const view = confirmRide(store, 'Yu', T0 + 1000)
    expect(view?.status).toBe('waiting_others')
    expect(view?.lockedFare).toBe(yu.finalFare)
    expect(view?.waitingFor).toBe(2)
    expect(paymentsFor(store, 'Yu')).toEqual([
      expect.objectContaining({ kind: 'fare', amount: yu.finalFare, status: 'authorized' }),
    ])
  })

  it('按兩次不會重複授權', () => {
    settledShare(store)
    confirmRide(store, 'Yu', T0 + 1000)
    confirmRide(store, 'Yu', T0 + 2000)
    expect(paymentsFor(store, 'Yu')).toHaveLength(1)
  })

  it('全部人都確認了才派車，三人同一台車', () => {
    settledShare(store)
    confirmRide(store, 'Yu', T0 + 1000)
    confirmRide(store, 'Lin', T0 + 2000)
    expect(rideViewFor(store, 'Yu', T0 + 2500)?.status).toBe('waiting_others')
    const maggie = confirmRide(store, 'Maggie', T0 + 3000)
    expect(maggie?.status).toBe('dispatched')
    expect(maggie?.taxi?.plate).toBeTruthy()
    expect(rideViewFor(store, 'Yu', T0 + 3500)?.taxi).toEqual(maggie?.taxi)
  })
})

describe('1 分鐘沒確認', () => {
  it('沒確認的人移出這團、改成自己一團；其他人照常派車', () => {
    settledShare(store)
    confirmRide(store, 'Yu', T0 + 1000)
    confirmRide(store, 'Lin', T0 + 2000)
    const yu = rideViewFor(store, 'Yu', T0 + MIN + 1)
    expect(yu?.status).toBe('dispatched')
    // Maggie 改成自己一團，還沒確認，可以再叫車。
    const maggie = readMatchFor(store, 'Maggie')
    expect(maggie?.status).toBe('solo')
    expect(maggie?.riders).toHaveLength(1)
    expect(rideViewFor(store, 'Maggie', T0 + MIN + 2)?.status).toBe('unconfirmed')
  })

  it('自己搭的人按確認就直接派車', () => {
    settledShare(store)
    confirmRide(store, 'Yu', T0 + 1000)
    confirmRide(store, 'Lin', T0 + 2000)
    rideViewFor(store, 'Maggie', T0 + MIN + 1)
    expect(confirmRide(store, 'Maggie', T0 + MIN + 5000)?.status).toBe('dispatched')
  })

  it('沒確認的人太多、剩不到 2 人共乘：剩下的人改自己搭的一台車', () => {
    settledShare(store)
    confirmRide(store, 'Yu', T0 + 1000)
    const view = rideViewFor(store, 'Yu', T0 + MIN + 1)
    expect(view?.status).toBe('dispatched')
    expect(readMatchFor(store, 'Yu')?.status).toBe('solo')
  })
})
