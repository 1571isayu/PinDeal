import type { Lang } from '../lang.ts'
import type { Username } from '../types.ts'
import type { Pitch, SurplusAxis } from './match.ts'

export function buildTheater(input: {
  username: Username
  pitch: Pitch | null
  // true：這次路線改不動，要求做不到。
  pitchUnused?: boolean
  outcome: 'share' | 'solo'
  finalWalkMin: number
  finalRideMin: number
  finalFare: number
}, lang: Lang = 'en'): string[] {
  void input.username
  if (lang === 'zh') return buildTheaterZh(input)
  // 沒有 pitch：乘客沒有寫出優先順序，代理人只檢查牆。
  const ask = input.pitch
    ? `I pushed ${axisPhrase(input.pitch.axis)} and offered ${axisPhrase(input.pitch.give)}.`
    : 'You set no extra request, so I asked for nothing extra.'
  const unused = input.pitch && input.pitchUnused ? ' The route could not change for it this time.' : ''
  if (input.outcome === 'solo') {
    return [
      'A hard wall was hit, so this is a veto.',
      `${ask} The shared plan still failed.`,
      'You take a solo taxi.',
      `Your fare is NT$${input.finalFare}.`,
    ]
  }
  return [
    'I scored this shared plan against your walls only.',
    ask + unused,
    `Walk stays at ${input.finalWalkMin} min. Ride stays at ${input.finalRideMin} min.`,
    `Your fare is NT$${input.finalFare}.`,
  ]
}

// 中文版：句子與英文版一一對應。
function buildTheaterZh(input: {
  pitch: Pitch | null
  pitchUnused?: boolean
  outcome: 'share' | 'solo'
  finalWalkMin: number
  finalRideMin: number
  finalFare: number
}): string[] {
  const ask = input.pitch
    ? `我幫你爭取${axisPhraseZh(input.pitch.axis)}，願意讓出${axisPhraseZh(input.pitch.give)}。`
    : '你沒有額外要求，所以我沒有另外爭取。'
  const unused = input.pitch && input.pitchUnused ? '這次路線改不動，所以做不到。' : ''
  if (input.outcome === 'solo') {
    return ['有人的條件沒辦法滿足，這個共乘方案不成立。', `${ask}共乘方案還是不成立。`, '你改成自己搭。', `你的車資是 NT$${input.finalFare}。`]
  }
  return [
    '我只用你設定的條件來評估這個共乘方案。',
    ask + unused,
    `走路 ${input.finalWalkMin} 分鐘，坐車 ${input.finalRideMin} 分鐘。`,
    `你的車資是 NT$${input.finalFare}。`,
  ]
}

function axisPhraseZh(axis: SurplusAxis): string {
  switch (axis) {
    case 'fare':
      return '車資'
    case 'walk':
      return '少走一點路'
    case 'ride':
      return '少坐一點車'
    case 'ontime':
      return '準時抵達'
    default: {
      const _exhaustive: never = axis
      return _exhaustive
    }
  }
}

function axisPhrase(axis: SurplusAxis): string {
  switch (axis) {
    case 'fare':
      return 'fare'
    case 'walk':
      return 'a shorter walk'
    case 'ride':
      return 'a shorter ride'
    case 'ontime':
      return 'on-time arrival'
    default: {
      const _exhaustive: never = axis
      return _exhaustive
    }
  }
}
