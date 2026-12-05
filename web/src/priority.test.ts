import { describe, expect, it } from 'vitest'
import { PRIORITY_OPTIONS, WALK_MAX, WALK_MIN, worstDelayMin } from './priority'

describe('我最在意的選項', () => {
  it('第一個是「沒有特別」（預設），共五個', () => {
    expect(PRIORITY_OPTIONS[0]).toMatchObject({ value: null, zh: '沒有特別' })
    expect(PRIORITY_OPTIONS.map((option) => option.zh)).toEqual(['沒有特別', '準時', '便宜', '少走路', '少繞路'])
  })
})

describe('步行範圍與最壞情況', () => {
  it('步行拉桿 5–15 分鐘', () => {
    expect([WALK_MIN, WALK_MAX]).toEqual([5, 15])
  })

  it('最壞晚到 = 上車前走 + 車上多坐 + 下車後走', () => {
    expect(worstDelayMin(8, 6)).toBe(22)
    expect(worstDelayMin(0, 10)).toBe(10)
  })
})
