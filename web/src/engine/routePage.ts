import type { Place, RiderDemand, Username } from '../types.ts'
import { riderCircles, type Circle } from './corridor.ts'

export type RoutePageSnapshot = {
  pickup: Place
  dropoff: Place
  soloDurationMin: number
  soloDistanceKm: number
  extraTimeMin: number
  sharedCapMin: number
  maxWalkMin: number
  bags: number
  accessible: boolean
  extraPay: boolean
  notes: string
  originCircle: Circle
  destCircle: Circle
}

export type MatchJoinBody = {
  username: Username
  demand: RiderDemand
  routePage: RoutePageSnapshot
}

export function walkLimitOf(accessible: boolean, maxWalkMin: number): number {
  return accessible ? 0 : maxWalkMin
}

export function snapshotRoutePage(input: {
  pickup: Place
  dropoff: Place
  soloDurationMin: number
  soloDistanceKm: number
  extraTimeMin: number
  maxWalkMin: number
  bags: number
  accessible: boolean
  extraPay: boolean
  notes: string
}): RoutePageSnapshot {
  // 要輪椅位的人在門口上下車：步行上限一律 0（參考 Via 的 ADA rider）。
  const maxWalkMin = walkLimitOf(input.accessible, input.maxWalkMin)
  const circles = riderCircles(input.pickup, input.dropoff, maxWalkMin)
  return {
    pickup: input.pickup,
    dropoff: input.dropoff,
    soloDurationMin: input.soloDurationMin,
    soloDistanceKm: input.soloDistanceKm,
    extraTimeMin: input.extraTimeMin,
    sharedCapMin: input.soloDurationMin + input.extraTimeMin,
    maxWalkMin,
    bags: input.bags,
    accessible: input.accessible,
    extraPay: input.extraPay,
    notes: input.notes,
    originCircle: circles.origin,
    destCircle: circles.dest,
  }
}

