import type { Priority, RiderDemand, StructuredDemand } from '../types.ts'

export function flagsFromText(text: string) {
  return {
    extraPay: /多付|加價|pay extra|surcharge/i.test(text),
    accessibility: /無障礙|輪椅|accessib|wheelchair/i.test(text),
    needTrunk: /後車廂|大行李|trunk|suitcase/i.test(text),
    canMeet: /集合|meet nearby|meetup/i.test(text),
  }
}

// 優先順序只來自乘客自己選的「我最在意」。沒選就是 null（沒有特別），不從備註猜。
// 舊的設定只有「願意多付錢準時到」的勾選，勾了就當作「準時」。
function statedPriority(extraPay: boolean, stated: Priority | null): Priority | null {
  if (stated) return stated
  return extraPay ? 'time' : null
}

function inferTime(text: string): string | null {
  const match = text.match(/(\d{1,2}:\d{2})/)
  if (!match?.[1]) return null
  const raw = match[1]
  return raw.length === 4 ? `0${raw}` : raw
}

function inferLuggage(text: string, fallback: number): number {
  if (/兩個大行李|兩件大行李|two large/i.test(text)) return Math.max(2, fallback)
  const match = text.match(/(\d+)\s*(個?大?行李|bags?|suitcases?)/i)
  if (match?.[1]) return Math.max(Number(match[1]), fallback)
  return fallback
}

export function parseDemand(demand: RiderDemand): StructuredDemand {
  const text = `${demand.rawText} ${demand.extraDemand}`
  const flags = flagsFromText(text)
  const extras: string[] = []
  if (demand.accessibility || flags.accessibility) extras.push('Accessible vehicle')
  if (demand.luggageCount >= 2 || flags.needTrunk) extras.push('Needs trunk')
  if (demand.extraPay || flags.extraPay) extras.push('Will pay extra')
  if (flags.canMeet) extras.push('Can meet nearby')
  if (demand.extraDemand.trim()) extras.push(demand.extraDemand.trim())

  return {
    riderId: demand.id,
    origin: demand.origin?.name ?? '',
    destination: demand.destination?.name ?? '',
    latestArrival: demand.latestArrival || inferTime(text),
    maxWaitMin: demand.maxWaitMin,
    maxWalkMin: demand.maxWalkMin,
    maxDetourMin: demand.maxDetourMin,
    luggage: inferLuggage(text, demand.luggageCount),
    accessibility: demand.accessibility || flags.accessibility,
    extraPay: demand.extraPay || flags.extraPay,
    priority: statedPriority(demand.extraPay, demand.priority),
    extras: [...new Set(extras)],
  }
}

export function parseDemands(demands: RiderDemand[]): StructuredDemand[] {
  return demands.map(parseDemand)
}
