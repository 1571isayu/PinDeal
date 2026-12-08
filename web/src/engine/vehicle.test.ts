import { describe, expect, it } from 'vitest'
import { fitVehicle, VEHICLES, vehicleFare, vehicleFor, vehicleName } from './vehicle'

const plain = (bags = 0) => ({ accessible: false, bags })
const wheelchair = (bags = 0) => ({ accessible: true, bags })

describe('VEHICLES', () => {
  it('一般計程車：4 位、行李 2 件、沒有輪椅位', () => {
    expect(VEHICLES.standard).toMatchObject({ seats: 4, wheelchairs: 0, bags: 2 })
  })

  it('大車：6 位、行李 4 件、車資 1.2 倍', () => {
    expect(VEHICLES.large).toMatchObject({ seats: 6, wheelchairs: 0, bags: 4, fareMultiplier: 1.2 })
  })

  it('無障礙計程車：輪椅 1 位 + 4 位、行李 1 件', () => {
    expect(VEHICLES.accessible).toMatchObject({ seats: 4, wheelchairs: 1, bags: 1 })
  })
})

describe('vehicleFor 選車', () => {
  it('沒有人要輪椅位用一般計程車', () => {
    expect(vehicleFor([plain(), plain()])?.id).toBe('standard')
  })

  it('有人要輪椅位用無障礙計程車', () => {
    expect(vehicleFor([plain(), wheelchair()])?.id).toBe('accessible')
  })

  it('行李 2 件以內用一般計程車，3–4 件改叫大車，5 件放不下', () => {
    expect(vehicleFor([plain(1), plain(1)])?.id).toBe('standard')
    expect(vehicleFor([plain(2), plain(1)])?.id).toBe('large')
    expect(vehicleFor([plain(1), plain(1), plain(1), plain(1)])?.id).toBe('large')
    expect(vehicleFor([plain(2), plain(1), plain(1), plain(1)])).toBeNull()
  })

  it('無障礙計程車：全團 1 件可以，2 件不行', () => {
    expect(vehicleFor([wheelchair(), plain(1)])).not.toBeNull()
    expect(vehicleFor([wheelchair(1), plain(1)])).toBeNull()
  })

  it('兩位要輪椅位放不下', () => {
    expect(vehicleFor([wheelchair(), wheelchair()])).toBeNull()
  })

  it('一般計程車 4 位，5–6 位改叫大車，7 位放不下；輪椅 1 位不占一般座位', () => {
    expect(vehicleFor([plain(), plain(), plain(), plain()])?.id).toBe('standard')
    expect(vehicleFor([plain(), plain(), plain(), plain(), plain()])?.id).toBe('large')
    expect(vehicleFor(Array.from({ length: 7 }, () => plain()))).toBeNull()
    expect(vehicleFor([wheelchair(), plain(), plain(), plain(), plain()])).not.toBeNull()
  })
})

describe('fitVehicle 先到先上車', () => {
  it('照順序放，放不下的人排除，後面放得下的人仍可上車', () => {
    const riders = [
      { name: 'Yu', need: plain(1) },
      { name: 'Isa', need: plain(4) },
      { name: 'Lin', need: plain(1) },
      { name: 'Maggie', need: plain(0) },
    ]
    const fit = fitVehicle(riders, (rider) => rider.need)
    expect(fit.kept.map((rider) => rider.name)).toEqual(['Yu', 'Lin', 'Maggie'])
    expect(fit.dropped.map((rider) => rider.name)).toEqual(['Isa'])
  })

  it('第二位要輪椅位的人排除', () => {
    const fit = fitVehicle([wheelchair(), plain(), wheelchair()], (need) => need)
    expect(fit.kept).toHaveLength(2)
    expect(fit.dropped).toHaveLength(1)
  })
})

describe('大車車資與名稱', () => {
  it('大車是跳表的 1.2 倍，取到 5 元；一般計程車不變', () => {
    expect(vehicleFare(1000, VEHICLES.large)).toBe(1200)
    expect(vehicleFare(1090, VEHICLES.large)).toBe(1310)
    expect(vehicleFare(1090, VEHICLES.standard)).toBe(1090)
  })

  it('中文叫「大車（6 人座）」', () => {
    expect(vehicleName('large', 'zh')).toBe('大車（6 人座）')
    expect(vehicleName('standard', 'zh')).toBe('計程車')
  })
})
