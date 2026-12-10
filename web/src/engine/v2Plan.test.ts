import { describe, expect, it } from 'vitest'
import { PLACES } from '../data'
import { riderCircles } from './corridor'
import { planShareRoute, walkMinBetween, type ShareRiderInput, type ShareRoutePlan } from './shareRoute'
import { applyPlanPitch, tidyLoneStops } from './v2Plan'
import type { Place, RiderId } from '../types'

function inputOf(riderId: RiderId, pickup: Place, dropoff: Place, maxWalkMin: number): ShareRiderInput {
  const circles = riderCircles(pickup, dropoff, maxWalkMin)
  return { riderId, pickup, dropoff, originCircle: circles.origin, destCircle: circles.dest, maxWalkMin }
}

const t2 = PLACES.tpeT2
// Yu、Lin 住得近，走到同一個集合點；Isa 在西門町門口上車。
const yu = inputOf('A', PLACES.ntue, t2, 5)
const lin = inputOf('B', PLACES.ntueKids, t2, 8)
const isa = inputOf('C', PLACES.ximending, t2, 3)

describe('applyPlanPitch 少走路（到門口接）', () => {
  it('原本要走路的人改成門口上車，走路變 0', () => {
    const plan = planShareRoute([yu, lin, isa])!
    expect(plan.byRider.A!.walkMin).toBeGreaterThan(0)
    const result = applyPlanPitch(plan, [yu, lin, isa], 'A', 'door')
    expect(result.changed).toBe(true)
    expect(result.plan.byRider.A!.board).toMatchObject({ lat: yu.pickup.lat, lng: yu.pickup.lng })
    expect(result.plan.byRider.A!.walkMin).toBe(0)
    // 原本的計畫不變。
    expect(plan.byRider.A!.walkMin).toBeGreaterThan(0)
  })

  it('已經在門口上車的人做不到，不改任何東西', () => {
    const plan = planShareRoute([yu, lin, isa])!
    const result = applyPlanPitch(plan, [yu, lin, isa], 'C', 'door')
    expect(result.changed).toBe(false)
    expect(result.plan).toBe(plan)
  })
})

// 三個人都在自己門口上車的計畫（手動排，結果固定）。
function doorPlan(): ShareRoutePlan {
  const snap = (input: ShareRiderInput) => ({
    board: { lat: input.pickup.lat, lng: input.pickup.lng },
    alight: { lat: input.dropoff.lat, lng: input.dropoff.lng },
    walkMin: 0,
  })
  return { spineA: { lat: yu.pickup.lat, lng: yu.pickup.lng }, spineB: { lat: t2.lat, lng: t2.lng }, byRider: { A: snap(yu), B: snap(lin), C: snap(isa) } }
}

describe('applyPlanPitch 便宜（走到別人的站）', () => {
  it('步行圈內有別人的站：改到那一站上車，少停一站', () => {
    const result = applyPlanPitch(doorPlan(), [yu, lin, isa], 'B', 'merge')
    expect(result.changed).toBe(true)
    expect(result.plan.byRider.B!.board).toEqual(result.plan.byRider.A!.board)
    expect(result.plan.byRider.B!.walkMin).toBe(walkMinBetween(lin.pickup, yu.pickup))
    expect(result.plan.byRider.B!.walkMin).toBeLessThanOrEqual(8)
  })

  it('走過去會超過走路上限：做不到', () => {
    const linNoWalk = inputOf('B', PLACES.ntueKids, t2, 1)
    const result = applyPlanPitch(doorPlan(), [yu, linNoWalk, isa], 'B', 'merge')
    expect(result.changed).toBe(false)
  })

  it('附近沒有別人的站：做不到', () => {
    const result = applyPlanPitch(doorPlan(), [yu, lin, isa], 'C', 'merge')
    expect(result.changed).toBe(false)
  })
})

describe('applyPlanPitch 準時／少繞路（請途中的人走到別人的站）', () => {
  it('途中有人可以走到別人的站：他多走一點，少停一站，記為幫忙的人', () => {
    const result = applyPlanPitch(doorPlan(), [yu, lin, isa], 'A', 'clear')
    expect(result.changed).toBe(true)
    expect(result.helpers).toEqual(['B'])
    expect(result.plan.byRider.B!.board).toEqual(result.plan.byRider.A!.board)
    // Isa 走不到別人的站，不動。
    expect(result.plan.byRider.C!.board).toMatchObject({ lat: isa.pickup.lat, lng: isa.pickup.lng })
  })

  it('別人的站不在自己的途中（在自己上車之前）：做不到', () => {
    const result = applyPlanPitch(doorPlan(), [yu, lin, isa], 'C', 'clear')
    expect(result.changed).toBe(false)
    expect(result.helpers).toEqual([])
  })
})

describe('tidyLoneStops', () => {
  it('變成自己一個人在集合點上車的人，改在自己門口上車，不用走路', () => {
    const plan = planShareRoute([yu, lin, isa])!
    const lone = applyPlanPitch(plan, [yu, lin, isa], 'B', 'door').plan
    expect(lone.byRider.A!.walkMin).toBeGreaterThan(0)
    const tidy = tidyLoneStops(lone, [yu, lin, isa])
    expect(tidy.byRider.A!.board).toMatchObject({ lat: yu.pickup.lat, lng: yu.pickup.lng })
    expect(tidy.byRider.A!.walkMin).toBe(0)
  })

  it('跟別人同一站的人不動', () => {
    const plan = planShareRoute([yu, lin, isa])!
    const tidy = tidyLoneStops(plan, [yu, lin, isa])
    expect(tidy.byRider.A!.board).toEqual(plan.byRider.A!.board)
    expect(tidy.byRider.B!.board).toEqual(plan.byRider.B!.board)
  })
})
