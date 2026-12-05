import { pick, type Lang } from '../lang'
import { buildTheater } from './theater'
import type { Place } from '../types'
import { riderCircles, type Circle } from './corridor'
import type { MatchRecord, MatchRider, Username } from './match'
import type { VehicleId } from './vehicle'

export const THEATER_LINE_MS = 700

export type PayView = {
  title: string
  plan: string
  shareCount: number
  fare: number
}

export function ownRider(record: MatchRecord, username: Username): MatchRider | undefined {
  return record.riders.find((rider) => rider.username === username)
}

export function ownWalkCircles(
  record: MatchRecord | null,
  username: Username,
  you: { origin: Place; destination: Place; maxWalkMin: number },
): { origin: Circle; dest: Circle } {
  const me = record ? ownRider(record, username) : undefined
  if (me) {
    return { origin: me.routePage.originCircle, dest: me.routePage.destCircle }
  }
  return riderCircles(you.origin, you.destination, you.maxWalkMin)
}

export function isMatchReady(record: MatchRecord, username: Username): boolean {
  switch (record.status) {
    case 'collecting':
      return false
    case 'settled':
    case 'solo':
      return ownRider(record, username) != null
    default: {
      const _exhaustive: never = record.status
      return _exhaustive
    }
  }
}

export function canSkipToPay(record: MatchRecord | null, username: Username): boolean {
  if (!record) return false
  return isMatchReady(record, username)
}

// 英文：伺服器存的對話（可能經過 LLM 改寫）。中文：用自己的結果照範本產生。
export function ownTheater(record: MatchRecord, username: Username, lang: Lang = 'en'): string[] {
  const me = ownRider(record, username)
  if (!me) return []
  if (lang === 'en') return me.theater
  return buildTheater(
    {
      username: me.username,
      pitch: me.pitch,
      outcome: me.outcome,
      finalWalkMin: me.finalWalkMin,
      finalRideMin: me.finalRideMin,
      finalFare: me.finalFare,
    },
    lang,
  )
}

export function sharePaxCount(record: MatchRecord): number {
  return record.riders.filter((rider) => rider.outcome === 'share').length
}

export function ownFare(record: MatchRecord, username: Username): number | null {
  const me = ownRider(record, username)
  return me ? me.finalFare : null
}

// 車種寫在方案裡：要輪椅位的團（或自己搭的人）叫無障礙計程車。
export function planCopy(outcome: MatchRider['outcome'], vehicle: VehicleId = 'standard', lang: Lang = 'en'): string {
  const accessible = vehicle === 'accessible'
  const taxi = accessible ? 'wheelchair accessible taxi' : 'taxi'
  const taxiZh = accessible ? '無障礙計程車' : '計程車'
  switch (outcome) {
    case 'share':
      return pick(lang, `Shared ${taxi} plan. Meter split after pickup.`, `共乘${taxiZh}方案，上車後一起跳表分帳。`)
    case 'solo':
      return pick(lang, `Solo ${taxi}`, `自己搭${taxiZh}`)
    default: {
      const _exhaustive: never = outcome
      return _exhaustive
    }
  }
}

export function payTitle(outcome: MatchRider['outcome'], lang: Lang = 'en'): string {
  switch (outcome) {
    case 'share':
      return pick(lang, 'Negotiation result', '協商結果')
    case 'solo':
      return pick(lang, 'Solo taxi', '自己搭')
    default: {
      const _exhaustive: never = outcome
      return _exhaustive
    }
  }
}

export function payView(record: MatchRecord, username: Username, lang: Lang = 'en'): PayView | null {
  if (!isMatchReady(record, username)) return null
  const me = ownRider(record, username)
  if (!me) return null
  return {
    title: payTitle(me.outcome, lang),
    plan: planCopy(me.outcome, vehicleOf(record, me), lang),
    shareCount: sharePaxCount(record),
    fare: me.finalFare,
  }
}

export function vehicleOf(record: MatchRecord, me: MatchRider): VehicleId {
  if (me.outcome === 'share' && record.trip) return record.trip.vehicle
  return me.routePage.accessible ? 'accessible' : 'standard'
}

export function trackFare(
  record: MatchRecord | null,
  username: Username,
  fallbackFare: number,
): number {
  if (!record) return fallbackFare
  return payView(record, username)?.fare ?? fallbackFare
}

export function payVisibleText(view: PayView): string {
  return `${view.title} ${view.plan} ${view.shareCount} NT$${view.fare}`
}

export function keepOwnMatch(
  current: MatchRecord | null,
  incoming: MatchRecord,
  username: Username,
): MatchRecord {
  // 同一團的更新（例如同團有人取消後重算）一律收下。伺服器只回傳自己所在的團。
  if (current && current.id !== '' && incoming.id === current.id) return incoming
  if (current?.status === 'collecting' && current.joins.some((join) => join.username === username)) {
    switch (incoming.status) {
      case 'collecting':
        return incoming
      case 'settled':
      case 'solo':
        return ownStopsMatchJoin(current, incoming, username) ? incoming : current
      default: {
        const _exhaustive: never = incoming.status
        return _exhaustive
      }
    }
  }
  if (current && isMatchReady(current, username)) return current
  return incoming
}

function ownStopsMatchJoin(
  current: MatchRecord,
  incoming: MatchRecord,
  username: Username,
): boolean {
  const join = current.joins.find((item) => item.username === username)
  const me = ownRider(incoming, username)
  if (!join || !me) return false
  return (
    join.routePage.pickup.id === me.routePage.pickup.id &&
    join.routePage.dropoff.id === me.routePage.dropoff.id
  )
}
