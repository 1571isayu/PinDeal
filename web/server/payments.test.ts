import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openMatchStore, type MatchStore } from './matchStore.ts'
import { authorize, capture, chargeFee, openPayments, paymentsFor, readPayment, voidPayment } from './payments.ts'

let store: MatchStore

beforeEach(() => {
  store = openMatchStore(':memory:')
  openPayments(store)
})

afterEach(() => {
  store.close()
})

describe('模擬金流', () => {
  it('授權後是 authorized，金額是一口價', () => {
    const id = authorize(store, 'Yu', '1', 120, 0)
    expect(readPayment(store, id)).toMatchObject({ kind: 'fare', amount: 120, status: 'authorized' })
  })

  it('扣款不超過授權金額', () => {
    const id = authorize(store, 'Yu', '1', 120, 0)
    expect(capture(store, id, 150, 1)).toBe(120)
    expect(readPayment(store, id)).toMatchObject({ amount: 120, status: 'captured' })
  })

  it('扣款比授權少時照實際金額', () => {
    const id = authorize(store, 'Yu', '1', 120, 0)
    expect(capture(store, id, 90, 1)).toBe(90)
  })

  it('取消時放掉授權；放掉後不能再扣款', () => {
    const id = authorize(store, 'Yu', '1', 120, 0)
    voidPayment(store, id, 1)
    expect(readPayment(store, id)?.status).toBe('voided')
    expect(capture(store, id, 120, 2)).toBe(0)
  })

  it('取消費直接扣款；0 元不記', () => {
    chargeFee(store, 'Yu', '1', 40, 0)
    chargeFee(store, 'Yu', '1', 0, 0)
    expect(paymentsFor(store, 'Yu')).toEqual([expect.objectContaining({ kind: 'cancel_fee', amount: 40, status: 'captured' })])
  })
})
