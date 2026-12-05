import type { Priority } from './types'

// 「我最在意」的選項：[值, 英文, 中文]。null 是「沒有特別」（預設）。
export const PRIORITY_OPTIONS: { value: Priority | null; en: string; zh: string }[] = [
  { value: null, en: 'Nothing special', zh: '沒有特別' },
  { value: 'time', en: 'On time', zh: '準時' },
  { value: 'price', en: 'Lower fare', zh: '便宜' },
  { value: 'walk', en: 'Less walking', zh: '少走路' },
  { value: 'direct', en: 'Fewer detours', zh: '少繞路' },
]

// 步行拉桿的範圍（上車前、下車後各算一次）。
export const WALK_MIN = 5
export const WALK_MAX = 15

// 最壞情況比自己搭晚多久到：上車前走 + 車上多坐 + 下車後走。
export function worstDelayMin(walkMin: number, extraRideMin: number): number {
  return walkMin * 2 + extraRideMin
}
