import { describe, expect, it } from 'vitest'
import { PLACES } from '../data'
import { snapshotRoutePage, walkLimitOf } from './routePage'

describe('walkLimitOf', () => {
  it('不要輪椅位：照自己設定的步行上限', () => {
    expect(walkLimitOf(false, 8)).toBe(8)
  })

  it('要輪椅位：步行上限一律 0', () => {
    expect(walkLimitOf(true, 8)).toBe(0)
  })
})

describe('snapshotRoutePage 要輪椅位的人', () => {
  const page = snapshotRoutePage({
    pickup: PLACES.hsinchuStation,
    dropoff: PLACES.nthuGym,
    soloDurationMin: 11,
    soloDistanceKm: 2.3,
    extraTimeMin: 8,
    maxWalkMin: 10,
    bags: 0,
    accessible: true,
    extraPay: false,
    notes: '',
  })

  it('步行上限記成 0', () => {
    expect(page.maxWalkMin).toBe(0)
  })

  it('兩個步行圈半徑都是 0：在門口上下車', () => {
    expect(page.originCircle.radiusKm).toBe(0)
    expect(page.destCircle.radiusKm).toBe(0)
  })

  it('重算一次結果不變（伺服器收到後會再算一次）', () => {
    expect(snapshotRoutePage(page)).toEqual(page)
  })
})
