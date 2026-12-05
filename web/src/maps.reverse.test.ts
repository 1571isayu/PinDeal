import { afterEach, describe, expect, it, vi } from 'vitest'
import { nameFromAddress, reverseGeocode } from './maps'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('nameFromAddress', () => {
  it('去掉國家與郵遞區號，取第一段', () => {
    expect(nameFromAddress('台灣300新竹市東區中華路二段445號')).toBe('新竹市東區中華路二段445號')
    expect(nameFromAddress('NTHU Gymnasium, Guangfu Rd, Hsinchu')).toBe('NTHU Gymnasium')
  })
})

describe('reverseGeocode 在地圖上選點', () => {
  it('地圖服務回傳地址時用它', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ name: '新竹火車站', display_name: '新竹火車站, 中華路二段, 新竹市' })),
    )
    const place = await reverseGeocode(24.8018, 120.9717)
    expect(place.name).toBe('新竹火車站')
    expect(place.address).toContain('中華路二段')
    expect(place.lat).toBe(24.8018)
  })

  it('連不到地圖服務、靠近本地地點：用本地地點', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))))
    const place = await reverseGeocode(24.80181, 120.97171)
    expect(place.id).toBe('hsinchuStation')
  })

  it('連不到地圖服務、附近沒有地點：寫「地圖上選的位置」，座標當地址，照樣可以選', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))))
    const place = await reverseGeocode(24.9, 121.1)
    expect(place.name).toBe('地圖上選的位置')
    expect(place.address).toBe('24.90000, 121.10000')
    expect(place.id).toMatch(/^pin-/)
  })
})

describe('reverseGeocode 不會卡住', () => {
  it('地圖服務一直沒回應：4 秒後改用本地地點或座標', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)))
    const pending = reverseGeocode(24.80181, 120.97171)
    await vi.advanceTimersByTimeAsync(4100)
    expect((await pending).id).toBe('hsinchuStation')
    vi.useRealTimers()
  })
})
