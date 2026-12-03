import { describe, expect, it } from 'vitest'
import { splitByWeight } from './match'

function sum(values: number[]): number {
  return values.reduce((acc, value) => acc + value, 0)
}

describe('splitByWeight 淺層', () => {
  it('amount 為 0 時每人 0', () => {
    expect(splitByWeight(0, [100, 200])).toEqual([0, 0])
  })

  it('沒有人時回傳空陣列', () => {
    expect(splitByWeight(16, [])).toEqual([])
  })

  it('整除時照比例分', () => {
    expect(splitByWeight(30, [100, 200])).toEqual([10, 20])
    expect(splitByWeight(-30, [100, 200])).toEqual([-10, -20])
  })

  it('weight 全為 0 時平均分', () => {
    expect(splitByWeight(6, [0, 0, 0])).toEqual([2, 2, 2])
  })
})

describe('splitByWeight 捨入', () => {
  it('總和一定等於 amount', () => {
    for (const amount of [-17, -16, -1, 1, 7, 16, 23]) {
      for (const weights of [
        [112, 112, 111],
        [195, 120],
        [90, 90, 90, 90],
        [300, 1, 1],
      ]) {
        expect(sum(splitByWeight(amount, weights))).toBe(amount)
      }
    }
  })

  it('捨入差額給誤差最大的人，每人和精確值相差不超過 1', () => {
    const weights = [112, 112, 111]
    const shares = splitByWeight(-16, weights)
    const weightSum = sum(weights)
    shares.forEach((share, index) => {
      const exact = (-16 * weights[index]!) / weightSum
      expect(Math.abs(share - exact)).toBeLessThan(1)
    })
  })
})
