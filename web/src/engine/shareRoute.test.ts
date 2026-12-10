import { describe, expect, it } from 'vitest'
import { PLACES } from '../data'
import { riderCircles } from './corridor'
import { boardOrdersOf, planShareRoute, walkMinBetween, type ShareRiderInput } from './shareRoute'

const yuP = PLACES.hsinchuStation
const yuD = PLACES.nthuGym
const linP = PLACES.hsinchuBeida
const linD = PLACES.nthuLibrary
const isaP = PLACES.hsinchuDongmen
const isaD = PLACES.nthuMainGate

function inputOf(
  riderId: ShareRiderInput['riderId'],
  pickup: typeof yuP,
  dropoff: typeof yuD,
  maxWalkMin: number,
): ShareRiderInput {
  const circles = riderCircles(pickup, dropoff, maxWalkMin)
  return {
    riderId,
    pickup,
    dropoff,
    originCircle: circles.origin,
    destCircle: circles.dest,
    maxWalkMin,
  }
}

function pickLatLng(place: { lat: number; lng: number }) {
  return { lat: place.lat, lng: place.lng }
}

describe('planShareRoute', () => {
  it('少於 2 人回 null', () => {
    expect(planShareRoute([inputOf('A', yuP, yuD, 8)])).toBeNull()
  })

  it('上車點步行圈沒有交集：車子到每個人門口接，上車這一端不用走路', () => {
    const near = inputOf('A', yuP, yuD, 0)
    const far = inputOf('B', isaP, yuD, 0)
    const plan = planShareRoute([near, far])
    expect(plan).not.toBeNull()
    expect(plan!.byRider.A!.board).toMatchObject(pickLatLng(yuP))
    expect(plan!.byRider.B!.board).toMatchObject(pickLatLng(isaP))
    expect(plan!.byRider.A!.walkMin).toBe(walkMinBetween(yuD, plan!.byRider.A!.alight))
  })

  it('步行圈有重疊的人走到同一個集合點，跟誰都沒重疊的人在門口上車', () => {
    const ntue = PLACES.ntue
    const kids = PLACES.ntueKids
    const ximen = PLACES.ximending
    const t2 = PLACES.tpeT2
    const plan = planShareRoute([inputOf('A', ntue, t2, 5), inputOf('B', kids, t2, 8), inputOf('C', ximen, t2, 5)])
    expect(plan).not.toBeNull()
    expect(plan!.byRider.A!.board).toEqual(plan!.byRider.B!.board)
    expect(plan!.byRider.A!.walkMin).toBeGreaterThan(0)
    expect(plan!.byRider.A!.walkMin).toBeLessThanOrEqual(5)
    expect(plan!.byRider.B!.walkMin).toBeLessThanOrEqual(8)
    expect(plan!.byRider.C!.board).toMatchObject(pickLatLng(ximen))
    expect(plan!.byRider.C!.walkMin).toBe(0)
  })

  it('走路最多 0 分鐘的人在自己門口上車；別人走得到他門口就一起在那裡上車', () => {
    const t2 = PLACES.tpeT2
    const plan = planShareRoute([
      inputOf('A', PLACES.ntue, t2, 0),
      inputOf('B', PLACES.ntueKids, t2, 8),
      inputOf('C', PLACES.ximending, t2, 5),
    ])
    expect(plan!.byRider.A!.board).toMatchObject(pickLatLng(PLACES.ntue))
    expect(plan!.byRider.A!.walkMin).toBe(0)
    expect(plan!.byRider.B!.board).toMatchObject(pickLatLng(PLACES.ntue))
  })

  it('方向相反（一個人的下車點在另一個人的上車點那頭）回 null', () => {
    expect(planShareRoute([inputOf('A', yuP, yuD, 2), inputOf('B', yuD, yuP, 2)])).toBeNull()
  })

  it('同一走廊端點，每人在自己 Max walk 內扣到軸上；步行是上車前加下車後的合計', () => {
    const plan = planShareRoute([
      inputOf('A', yuP, yuD, 8),
      inputOf('B', linP, linD, 10),
      inputOf('C', isaP, isaD, 6),
    ])
    expect(plan).not.toBeNull()
    if (!plan) return
    const yu = plan.byRider.A
    const lin = plan.byRider.B
    const isa = plan.byRider.C
    expect(yu).toBeDefined()
    expect(lin).toBeDefined()
    expect(isa).toBeDefined()
    if (!yu || !lin || !isa) return
    expect(yu.walkMin).toBe(walkMinBetween(yuP, yu.board) + walkMinBetween(yuD, yu.alight))
    expect(lin.walkMin).toBe(walkMinBetween(linP, lin.board) + walkMinBetween(linD, lin.alight))
    expect(yu.walkMin).toBeLessThanOrEqual(8)
    expect(lin.walkMin).toBeLessThanOrEqual(10)
    expect(isa.walkMin).toBeLessThanOrEqual(6)
  })
})

describe('boardOrdersOf', () => {
  it('依真正的上車點排；同一點上車的人順序相同', () => {
    const t2 = PLACES.tpeT2
    const yu = inputOf('A', PLACES.ntue, t2, 5)
    const lin = inputOf('B', PLACES.ntueKids, t2, 8)
    const isa = inputOf('C', PLACES.ximending, t2, 3)
    const plan = planShareRoute([yu, lin, isa])!
    expect(plan.byRider.A!.board).toEqual(plan.byRider.B!.board)
    expect(boardOrdersOf(plan, ['A', 'B', 'C'])).toEqual({ A: 1, B: 1, C: 2 })
  })
})
