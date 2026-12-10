import { describe, expect, it } from 'vitest'
import type { RideView } from './ride'
import { cancelNotice, countdownCopy, isTaxiOnTheWay, minutesUntil, rideProgress, rideStatusCopy } from './rideCopy'

const T = Date.parse('2026-12-05T06:00:00.000Z')
const at = (ms: number) => new Date(T + ms).toISOString()

function ride(patch: Partial<RideView>): RideView {
  return {
    matchId: '1',
    status: 'unconfirmed',
    lockedFare: null,
    payable: 120,
    fee: 0,
    charged: null,
    confirmDeadline: null,
    dispatchedAt: null,
    freeCancelUntil: null,
    pickupAt: null,
    boardDeadline: null,
    dropoffAt: null,
    taxi: null,
    waitingFor: 0,
    ...patch,
  }
}

describe('countdownCopy', () => {
  it('寫成 m:ss；過了寫 0:00', () => {
    expect(countdownCopy(at(65_000), T)).toBe('1:05')
    expect(countdownCopy(at(-1000), T)).toBe('0:00')
    expect(countdownCopy(null, T)).toBe('')
  })
})

describe('rideStatusCopy', () => {
  it('還沒確認：寫倒數', () => {
    expect(rideStatusCopy(ride({ confirmDeadline: at(45_000) }), T)).toBe('Confirm within 0:45 to keep your seat.')
  })

  it('等其他人：單數與複數', () => {
    expect(rideStatusCopy(ride({ status: 'waiting_others', waitingFor: 1 }), T)).toMatch(/1 rider to confirm/)
    expect(rideStatusCopy(ride({ status: 'waiting_others', waitingFor: 2 }), T)).toMatch(/2 riders to confirm/)
  })

  it('取消有費用與沒費用', () => {
    expect(rideStatusCopy(ride({ status: 'cancelled', fee: 40 }), T)).toBe('Ride cancelled. Cancellation fee NT$40.')
    expect(rideStatusCopy(ride({ status: 'cancelled' }), T)).toBe('Ride cancelled. No fee.')
  })

  it('下車後寫扣款金額', () => {
    expect(rideStatusCopy(ride({ status: 'done', charged: 98 }), T)).toBe('Trip complete. Charged NT$98.')
  })
})

describe('cancelNotice', () => {
  it('還沒派車：免費', () => {
    expect(cancelNotice(ride({ status: 'waiting_others' }), T)).toBe('Cancel now: free.')
  })

  it('派車 3 分鐘內：寫免費取消還剩多久', () => {
    const view = ride({ status: 'dispatched', dispatchedAt: at(-60_000), freeCancelUntil: at(120_000) })
    expect(cancelNotice(view, T)).toBe('Free cancellation for 2:00. After that: NT$40.')
  })

  it('派車超過 3 分鐘：NT$40', () => {
    const view = ride({ status: 'dispatched', dispatchedAt: at(-200_000), freeCancelUntil: at(-20_000) })
    expect(cancelNotice(view, T)).toBe('Cancel now: NT$40 fee.')
  })

  it('已上車不能取消', () => {
    expect(cancelNotice(ride({ status: 'on_board' }), T)).toMatch(/cannot cancel/)
  })
})

describe('isTaxiOnTheWay / rideProgress', () => {
  it('派車後才去 Track 頁', () => {
    expect(isTaxiOnTheWay(ride({ status: 'waiting_others' }))).toBe(false)
    expect(isTaxiOnTheWay(ride({ status: 'dispatched' }))).toBe(true)
  })

  it('上車前在上車點，坐到一半是 0.5，下車後是 1', () => {
    const base = { pickupAt: at(0), dropoffAt: at(600_000) }
    expect(rideProgress(ride({ ...base, status: 'arrived' }), T + 300_000)).toBe(0)
    expect(rideProgress(ride({ ...base, status: 'on_board' }), T + 300_000)).toBeCloseTo(0.5)
    expect(rideProgress(ride({ ...base, status: 'done' }), T + 900_000)).toBe(1)
  })
})

describe('demo 團顯示真實分鐘數', () => {
  it('時間快 10 倍時，剩 1.2 分鐘顯示成 12 分鐘', () => {
    const pickupAt = new Date(T + 72_000).toISOString()
    expect(minutesUntil(pickupAt, T)).toBe(2)
    expect(minutesUntil(pickupAt, T, 0.1)).toBe(12)
    expect(rideStatusCopy(ride({ status: 'dispatched', pickupAt, timeScale: 0.1 }), T, 'zh')).toContain('12 分鐘後到你的上車點')
  })
})
