import type { LatLng, RiderId } from '../types.ts'
import { haversineKm, projectOntoSegment, type Circle } from './corridor.ts'
import type { ShareRoutePlan, ShareRiderInput } from './shareRoute.ts'
import { walkMinBetween } from './shareRoute.ts'

// v2：代理人依「我最在意」真的改路線或集合點，不是只改數字。
// 每一種要求對應一個做得到的改法：
// - 少走路：車子改到此人門口接、送到門口（多停一站，全車多一點時間）。此人多付車資補貼大家。
// - 便宜：此人多走一點，走到別人已經會停的站上車（或下車），少停一站。此人少付車資。
// - 準時：到門口接，或請途中的人合併站，選讓此人「走路＋坐車」最少的那個（match.ts 的 bestPlanPitch）。
// - 少繞路：此人坐車途中、自己一個人一站的其他乘客，請他們走到別人已經會停的站，
//   少停幾站，此人坐車時間變短。此人多付車資，補貼多走路的人。
// 做不到（例如已經在門口、附近沒有別的站可以走過去）時，這個要求不改任何東西，也不動車資。

export type PlanPitch = 'door' | 'merge' | 'clear'

export type PitchResult = {
  plan: ShareRoutePlan
  // 這個要求有沒有真的改到路線。
  changed: boolean
  // 因為這個要求多走路的其他乘客（準時／少繞路）。
  helpers: RiderId[]
}

// 同一點（10 m 內）。
function samePoint(left: LatLng, right: LatLng): boolean {
  return haversineKm(left, right) < 0.01
}

function copyPlan(plan: ShareRoutePlan): ShareRoutePlan {
  const byRider: ShareRoutePlan['byRider'] = {}
  for (const [id, snap] of Object.entries(plan.byRider)) {
    if (snap) byRider[id as RiderId] = { board: { ...snap.board }, alight: { ...snap.alight }, walkMin: snap.walkMin }
  }
  return { spineA: { ...plan.spineA }, spineB: { ...plan.spineB }, byRider }
}

function refreshWalk(plan: ShareRoutePlan, input: ShareRiderInput): void {
  const snap = plan.byRider[input.riderId]
  if (!snap) return
  snap.walkMin = walkMinBetween(input.pickup, snap.board) + walkMinBetween(input.dropoff, snap.alight)
}

type End = 'board' | 'alight'

function homeOf(input: ShareRiderInput, end: End): LatLng {
  return end === 'board' ? input.pickup : input.dropoff
}

function circleOf(input: ShareRiderInput, end: End): Circle {
  return end === 'board' ? input.originCircle : input.destCircle
}

// 此人在這一端是不是自己一個人一站（沒有別人在同一點上下車）。
function aloneAt(plan: ShareRoutePlan, riderId: RiderId, end: End): boolean {
  const point = plan.byRider[riderId]?.[end]
  if (!point) return false
  return Object.entries(plan.byRider).every(([id, snap]) => {
    if (id === riderId || !snap) return true
    return !samePoint(snap.board, point) && !samePoint(snap.alight, point)
  })
}

// 把此人這一端改到「別人已經會停、而且在他步行圈內」最近的一站。改成功回 true。
// 改完上下車走路合計不能超過此人的「走路最多」，超過就不改。
function mergeEnd(plan: ShareRoutePlan, input: ShareRiderInput, end: End): boolean {
  const snap = plan.byRider[input.riderId]
  if (!snap || !aloneAt(plan, input.riderId, end)) return false
  const home = homeOf(input, end)
  const circle = circleOf(input, end)
  const otherEnd: End = end === 'board' ? 'alight' : 'board'
  const otherWalk = walkMinBetween(homeOf(input, otherEnd), snap[otherEnd])
  let best: LatLng | null = null
  let bestKm = Infinity
  for (const [id, other] of Object.entries(plan.byRider)) {
    if (id === input.riderId || !other) continue
    const point = other[end]
    const km = haversineKm(home, point)
    const fitsBudget = walkMinBetween(home, point) + otherWalk <= input.maxWalkMin
    if (fitsBudget && km <= circle.radiusKm + 1e-6 && km < bestKm && !samePoint(point, snap[end])) {
      best = point
      bestKm = km
    }
  }
  if (!best) return false
  snap[end] = { lat: best.lat, lng: best.lng }
  return true
}

function tOf(plan: ShareRoutePlan, point: LatLng): number {
  return projectOntoSegment(point, plan.spineA, plan.spineB).tLine
}

// 套用一位乘客的要求。inputs 依加入順序；owner 是提出要求的人。
export function applyPlanPitch(
  plan: ShareRoutePlan,
  inputs: ShareRiderInput[],
  owner: RiderId,
  kind: PlanPitch,
): PitchResult {
  const next = copyPlan(plan)
  const me = inputs.find((input) => input.riderId === owner)
  const mine = next.byRider[owner]
  if (!me || !mine) return { plan, changed: false, helpers: [] }

  if (kind === 'door') {
    if (mine.walkMin === 0) return { plan, changed: false, helpers: [] }
    mine.board = { lat: me.pickup.lat, lng: me.pickup.lng }
    mine.alight = { lat: me.dropoff.lat, lng: me.dropoff.lng }
    refreshWalk(next, me)
    return { plan: next, changed: true, helpers: [] }
  }

  if (kind === 'merge') {
    const board = mergeEnd(next, me, 'board')
    const alight = mergeEnd(next, me, 'alight')
    if (!board && !alight) return { plan, changed: false, helpers: [] }
    refreshWalk(next, me)
    return { plan: next, changed: true, helpers: [] }
  }

  // clear：此人坐車途中，請自己一個人一站的其他乘客走到別人的站。
  const from = tOf(next, mine.board)
  const to = tOf(next, mine.alight)
  const helpers: RiderId[] = []
  for (const input of inputs) {
    if (input.riderId === owner) continue
    const snap = next.byRider[input.riderId]
    if (!snap) continue
    let moved = false
    for (const end of ['board', 'alight'] as const) {
      const t = tOf(next, snap[end])
      if (t > from + 1e-9 && t < to - 1e-9 && mergeEnd(next, input, end)) moved = true
    }
    if (moved) {
      refreshWalk(next, input)
      helpers.push(input.riderId)
    }
  }
  if (helpers.length === 0) return { plan, changed: false, helpers: [] }
  return { plan: next, changed: true, helpers }
}

// v2 改完後整理：有人變成自己一個人在集合點上車（或下車），那一站本來就要停，
// 改成停在他自己門口，站數不變，他也不用走那段路。
export function tidyLoneStops(plan: ShareRoutePlan, inputs: ShareRiderInput[]): ShareRoutePlan {
  const next = copyPlan(plan)
  for (const input of inputs) {
    const snap = next.byRider[input.riderId]
    if (!snap) continue
    let moved = false
    for (const end of ['board', 'alight'] as const) {
      const home = homeOf(input, end)
      if (samePoint(snap[end], home) || !aloneAt(next, input.riderId, end)) continue
      snap[end] = { lat: home.lat, lng: home.lng }
      moved = true
    }
    if (moved) refreshWalk(next, input)
  }
  return next
}
