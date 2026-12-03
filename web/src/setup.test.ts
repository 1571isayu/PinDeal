import { describe, expect, it } from 'vitest'
import { BLANK_DEFAULTS, blankDemand, cloneRider } from './data'
import { placeById, placeOrNull } from './geo'
import { demandFromLastSetup, initialDemand } from './setup'
import type { Place } from './types'

describe('blankDemand', () => {
  it('上下車點、備註、勾選都是空的', () => {
    const blank = blankDemand('mia_01')
    expect(blank).toMatchObject({
      name: 'mia_01',
      originId: '',
      destinationId: '',
      rawText: '',
      extraDemand: '',
      extraPay: false,
      accessibility: false,
      luggageCount: 0,
      priority: null,
    })
  })

  it('滑桿用表單預設值', () => {
    expect(blankDemand()).toMatchObject({
      maxWalkMin: BLANK_DEFAULTS.maxWalkMin,
      maxDetourMin: BLANK_DEFAULTS.maxDetourMin,
    })
  })

  it('空白的上下車點用 placeOrNull 讀到 null，不丟錯', () => {
    expect(placeOrNull(blankDemand().originId)).toBeNull()
    expect(placeOrNull('unknown-place')).toBeNull()
  })
})

describe('initialDemand', () => {
  it('沒登入時空白', () => {
    expect(initialDemand(null)).toEqual(blankDemand())
  })

  it('demo 帳號帶入人設，大小寫不分', () => {
    expect(initialDemand('chiang')).toEqual(cloneRider('C'))
    expect(initialDemand('Yu')).toEqual(cloneRider('A'))
  })

  it('一般帳號先空白', () => {
    expect(initialDemand('mia_01')).toEqual(blankDemand('mia_01'))
  })
})

describe('demandFromLastSetup', () => {
  const pickup: Place = { id: 'g-setup-1', name: 'Saved pickup', address: 'Road 1', lat: 24.8, lng: 120.97 }
  const dropoff: Place = { id: 'g-setup-2', name: 'Saved dropoff', address: 'Road 2', lat: 24.79, lng: 120.99 }

  it('帶回上次的上下車點與滑桿', () => {
    const demand = demandFromLastSetup('mia_01', {
      demand: { ...blankDemand('mia_01'), maxWalkMin: 9, rawText: 'cheaper please' },
      pickup,
      dropoff,
    })
    expect(demand).toMatchObject({ originId: 'g-setup-1', destinationId: 'g-setup-2', maxWalkMin: 9, rawText: 'cheaper please' })
  })

  it('記住搜尋到的地點，之後用 placeById 找得到', () => {
    demandFromLastSetup('mia_01', { demand: blankDemand('mia_01'), pickup, dropoff })
    expect(placeById('g-setup-1')).toEqual(pickup)
  })

  it('舊資料少了欄位時，用空白表單補上', () => {
    const partial = { maxWalkMin: 4 } as unknown as ReturnType<typeof blankDemand>
    const demand = demandFromLastSetup('mia_01', { demand: partial, pickup, dropoff })
    expect(demand.maxDetourMin).toBe(BLANK_DEFAULTS.maxDetourMin)
    expect(demand.priority).toBeNull()
  })
})
