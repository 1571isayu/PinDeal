import { describe, expect, it } from 'vitest'
import { dispatchTaxi } from './fleet.ts'

describe('dispatchTaxi 模擬車隊', () => {
  it('同一台車每次得到同樣的車（重新整理不會變）', () => {
    expect(dispatchTaxi('7:share', 'standard')).toEqual(dispatchTaxi('7:share', 'standard'))
  })

  it('有車號、車型、年份、駕駛、執業登記證、評價', () => {
    const taxi = dispatchTaxi('7:share', 'standard')
    expect(taxi.plate).toMatch(/^TD[A-H]-\d{4}$/)
    expect(taxi.model).not.toBe('')
    expect(taxi.year).toBeGreaterThanOrEqual(2020)
    expect(taxi.driverName).not.toBe('')
    expect(taxi.driverLicense).toMatch(/^TX-\d{6}$/)
    expect(taxi.rating).toBeGreaterThanOrEqual(4.6)
    expect(taxi.rating).toBeLessThanOrEqual(5)
  })

  it('無障礙計程車派無障礙車型', () => {
    const taxi = dispatchTaxi('8:share', 'accessible')
    expect(taxi.accessible).toBe(true)
    expect(taxi.model).toMatch(/Volkswagen/)
  })
})

describe('dispatchTaxi 大車', () => {
  it('大車派 6 人座多元計程車（黑色，不是小黃）', () => {
    const taxi = dispatchTaxi('car-1', 'large')
    expect(taxi.vehicle).toBe('large')
    expect(taxi.color).toBe('Black')
    expect(['Toyota Sienta', 'Volkswagen Touran', 'Toyota Alphard']).toContain(taxi.model)
  })
})
