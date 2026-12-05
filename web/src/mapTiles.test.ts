import { describe, expect, it } from 'vitest'
import { TILE_ATTRIBUTION, TILE_URL } from './mapTiles'

describe('地圖底圖', () => {
  it('用 OpenStreetMap 圖磚（不需要 key），不用要 key 的 CARTO', () => {
    expect(TILE_URL).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png')
    expect(TILE_URL).not.toContain('cartocdn')
  })

  it('有版權標示', () => {
    expect(TILE_ATTRIBUTION).toContain('OpenStreetMap')
  })
})
