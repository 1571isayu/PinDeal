import { describe, expect, it } from 'vitest'
import { isNightAt, soloMeter, TARIFFS, tariffAt, taxiMeter } from './taxiTariff'

// 台灣時間 = UTC+8。
const twTime = (hour: number, minute = 0) => Date.UTC(2026, 11, 4, hour - 8, minute)

describe('地區費率', () => {
  it('依上車點找最近的城市', () => {
    expect(tariffAt({ lat: 24.8015, lng: 120.9718 }).id).toBe('hsinchu')
    expect(tariffAt({ lat: 25.0478, lng: 121.517 }).id).toBe('taipei')
    expect(tariffAt({ lat: 24.9937, lng: 121.301 }).id).toBe('taoyuan')
    expect(tariffAt({ lat: 24.1477, lng: 120.6736 }).id).toBe('taichung')
  })

  it('同樣距離，各地起跳不同', () => {
    const fares = TARIFFS.map((tariff) => taxiMeter({ tariff, distanceKm: 0.5 }))
    expect(fares).toEqual(TARIFFS.map((tariff) => tariff.flagNt))
  })
})

describe('夜間時段（台灣時間 23:00–06:00）', () => {
  it('22:59 不是夜間，23:00 是夜間', () => {
    expect(isNightAt(twTime(22, 59))).toBe(false)
    expect(isNightAt(twTime(23, 0))).toBe(true)
  })

  it('05:59 是夜間，06:00 不是', () => {
    expect(isNightAt(twTime(5, 59))).toBe(true)
    expect(isNightAt(twTime(6, 0))).toBe(false)
  })
})

describe('soloMeter', () => {
  const hsinchu = { lat: 24.8015, lng: 120.9718 }

  it('新竹白天 3.2 km 照新竹費率', () => {
    expect(soloMeter({ pickup: hsinchu, distanceKm: 3.2, durationMin: 6, atMs: twTime(14) })).toBe(150)
  })

  it('新竹夜間多加夜間加成', () => {
    const day = soloMeter({ pickup: hsinchu, distanceKm: 3.2, durationMin: 6, atMs: twTime(14) })
    const night = soloMeter({ pickup: hsinchu, distanceKm: 3.2, durationMin: 6, atMs: twTime(23, 30) })
    expect(night - day).toBe(20)
  })
})
