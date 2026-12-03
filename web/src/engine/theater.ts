import type { Username } from '../types.ts'
import type { Pitch, SurplusAxis } from './match.ts'

export function buildTheater(input: {
  username: Username
  pitch: Pitch | null
  outcome: 'share' | 'solo'
  finalWalkMin: number
  finalRideMin: number
  finalFare: number
}): string[] {
  void input.username
  // 沒有 pitch：乘客沒有寫出優先順序，代理人只檢查牆。
  const ask = input.pitch
    ? `I pushed ${axisPhrase(input.pitch.axis)} and offered ${axisPhrase(input.pitch.give)}.`
    : 'You set no extra request, so I asked for nothing extra.'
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
    ask,
    `Walk stays at ${input.finalWalkMin} min. Ride stays at ${input.finalRideMin} min.`,
    `Your fare is NT$${input.finalFare}.`,
  ]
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
