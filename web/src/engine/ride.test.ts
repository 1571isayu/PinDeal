import { describe, expect, it } from 'vitest'
import {
  cancelFeeAt,
  CANCEL_FEE_NT,
  CONFIRM_WINDOW_MS,
  DEMO_TIME_SCALE,
  dropoffAtMs,
  FREE_CANCEL_MS,
  NO_SHOW_WAIT_MS,
  payableFare,
  pickupAtMs,
  TAXI_ETA_MIN,
  timeScaleOf,
} from './ride'

describe('規則數字', () => {
  it('確認 1 分鐘、免費取消 3 分鐘、司機等 3 分鐘、取消費 NT$40', () => {
    expect(CONFIRM_WINDOW_MS).toBe(60_000)
    expect(FREE_CANCEL_MS).toBe(180_000)
    expect(NO_SHOW_WAIT_MS).toBe(180_000)
    expect(CANCEL_FEE_NT).toBe(40)
  })
})

describe('payableFare 一口價', () => {
  it('還沒確認：付目前的車資', () => {
    expect(payableFare(null, 120)).toBe(120)
  })

  it('後來變貴：照確認時的價錢', () => {
    expect(payableFare(100, 130)).toBe(100)
  })

  it('後來變便宜：付比較少', () => {
    expect(payableFare(100, 80)).toBe(80)
  })
})

describe('cancelFeeAt 取消費', () => {
  const dispatched = 1_000_000

  it('還沒派車免費', () => {
    expect(cancelFeeAt(null, dispatched)).toBe(0)
  })

  it('派車 3 分鐘內免費（剛好 3 分鐘也免費）', () => {
    expect(cancelFeeAt(dispatched, dispatched + 60_000)).toBe(0)
    expect(cancelFeeAt(dispatched, dispatched + FREE_CANCEL_MS)).toBe(0)
  })

  it('派車超過 3 分鐘收 NT$40', () => {
    expect(cancelFeeAt(dispatched, dispatched + FREE_CANCEL_MS + 1)).toBe(40)
  })
})

describe('模擬時間', () => {
  it('一般團照實際時間；demo 團縮成 1/10', () => {
    expect(timeScaleOf('real')).toBe(1)
    expect(timeScaleOf('demo')).toBe(DEMO_TIME_SCALE)
  })

  it('車到上車點 = 派車 + 車子開過來 + 從第一站開到此人的站', () => {
    expect(pickupAtMs(0, 0, 1)).toBe(TAXI_ETA_MIN * 60_000)
    expect(pickupAtMs(0, 3, 1)).toBe((TAXI_ETA_MIN + 3) * 60_000)
    expect(pickupAtMs(0, 3, 0.1)).toBeCloseTo((TAXI_ETA_MIN + 3) * 6_000)
  })

  it('下車 = 上車 + 乘車時間', () => {
    expect(dropoffAtMs(1000, 12, 1)).toBe(1000 + 12 * 60_000)
  })
})
