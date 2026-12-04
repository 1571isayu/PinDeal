import { describe, expect, it } from 'vitest'
import { fitVehicle, VEHICLES, vehicleFor } from './vehicle'

const plain = (bags = 0) => ({ accessible: false, bags })
const wheelchair = (bags = 0) => ({ accessible: true, bags })

describe('VEHICLES', () => {
  it('一般計程車：4 位、行李 2 件、沒有輪椅位', () => {
    expect(VEHICLES.standard).toMatchObject({ seats: 4, wheelchairs: 0, bags: 2 })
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

  it('一般計程車：全團 2 件可以，3 件不行', () => {
    expect(vehicleFor([plain(1), plain(1)])).not.toBeNull()
    expect(vehicleFor([plain(2), plain(1)])).toBeNull()
  })

  it('無障礙計程車：全團 1 件可以，2 件不行', () => {
    expect(vehicleFor([wheelchair(), plain(1)])).not.toBeNull()
    expect(vehicleFor([wheelchair(1), plain(1)])).toBeNull()
  })

  it('兩位要輪椅位放不下', () => {
    expect(vehicleFor([wheelchair(), wheelchair()])).toBeNull()
  })

  it('一般座位最多 4 位；輪椅 1 位不占一般座位', () => {
    expect(vehicleFor([plain(), plain(), plain(), plain()])).not.toBeNull()
    expect(vehicleFor([plain(), plain(), plain(), plain(), plain()])).toBeNull()
    expect(vehicleFor([wheelchair(), plain(), plain(), plain(), plain()])).not.toBeNull()
  })
})

describe('fitVehicle 先到先上車', () => {
  it('照順序放，放不下的人排除，後面放得下的人仍可上車', () => {
    const riders = [
      { name: 'Yu', need: plain(1) },
      { name: 'Chiang', need: plain(2) },
      { name: 'Lin', need: plain(1) },
      { name: 'Yang', need: plain(0) },
    ]
    const fit = fitVehicle(riders, (rider) => rider.need)
    expect(fit.kept.map((rider) => rider.name)).toEqual(['Yu', 'Lin', 'Yang'])
    expect(fit.dropped.map((rider) => rider.name)).toEqual(['Chiang'])
  })

  it('第二位要輪椅位的人排除', () => {
    const fit = fitVehicle([wheelchair(), plain(), wheelchair()], (need) => need)
    expect(fit.kept).toHaveLength(2)
    expect(fit.dropped).toHaveLength(1)
  })
})
