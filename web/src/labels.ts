import { pick, type Lang } from './lang'
import type { SavedSlotId, StopKind } from './types'

// 常用地點的名稱：[英文, 中文]。
export const SLOT_LABELS: Record<SavedSlotId, [string, string]> = {
  home: ['Home', '家'],
  work: ['Work', '公司'],
  favorite: ['Favorite', '最愛'],
}

export function stopMark(kind: StopKind): string {
  switch (kind) {
    case 'pickup':
    case 'peerPickup':
      return 'P'
    case 'dropoff':
    case 'peerDropoff':
      return 'D'
    case 'meet':
      return '•'
    case 'walkStart':
      return 'S'
    case 'walkEnd':
      return 'E'
    default: {
      const _exhaustive: never = kind
      return _exhaustive
    }
  }
}

export function youBoardCopy(order: number, lang: Lang = 'en'): string {
  return pick(lang, `You board ${order}${ordinalSuffix(order)}.`, `你是第 ${order} 個上車。`)
}

export function youAreNthRiderCopy(name: string, order: number, lang: Lang = 'en'): string {
  return pick(lang, `${name}, you are the ${order}${ordinalSuffix(order)} rider.`, `${name}，你是第 ${order} 位乘客。`)
}

export function walkToSharedPickupCopy(lang: Lang = 'en'): string {
  return pick(lang, 'Walk to the shared pickup.', '走到共乘上車點。')
}

function ordinalSuffix(order: number): string {
  const n = Math.abs(order) % 100
  const last = n % 10
  if (n >= 11 && n <= 13) return 'th'
  switch (last) {
    case 1:
      return 'st'
    case 2:
      return 'nd'
    case 3:
      return 'rd'
    default:
      return 'th'
  }
}
