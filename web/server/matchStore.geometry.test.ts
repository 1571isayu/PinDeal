import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cloneHsinchuRider, PLACES } from '../src/data.ts'
import { commonMeetPoint, groupHasCommonIntersection, type Circle } from '../src/engine/corridor.ts'
import { usernameForRider } from '../src/engine/match.ts'
import { snapshotRoutePage, type MatchJoinBody } from '../src/engine/routePage.ts'
import { planShareRoute } from '../src/engine/shareRoute.ts'
import type { Place, RiderDemand, RiderId } from '../src/types.ts'
import { flushHold, joinMatch, openMatchStore, type MatchStore, writeMatch, readMatchById } from './matchStore.ts'
import { HOLD_IDLE_MS } from '../src/engine/hold.ts'

function pageFrom(
  demand: RiderDemand,
  pickup: Place,
  dropoff: Place,
) {
  return snapshotRoutePage({
    pickup,
    dropoff,
    soloDurationMin: 12,
    soloDistanceKm: 2.4,
    extraTimeMin: demand.maxDetourMin,
    maxWalkMin: demand.maxWalkMin,
    bags: demand.luggageCount,
    accessible: demand.accessibility,
    extraPay: demand.extraPay,
    notes: demand.rawText,
  })
}

function joinAt(id: RiderId, pickup: Place, dropoff: Place, maxWalkMin = 8): MatchJoinBody {
  const demand = { ...cloneHsinchuRider(id), maxWalkMin }
  return {
    username: usernameForRider(id),
    demand,
    routePage: pageFrom(demand, pickup, dropoff),
  }
}

function corridorJoin(id: RiderId): MatchJoinBody {
  const demand = cloneHsinchuRider(id)
  return {
    username: usernameForRider(id),
    demand,
    routePage: pageFrom(demand, demand.origin!, demand.destination!),
  }
}

function offsetKm(origin: { lat: number; lng: number }, eastKm: number, northKm: number): { lat: number; lng: number } {
  const latKm = 111.32
  const lngKm = 111.32 * Math.cos((origin.lat * Math.PI) / 180)
  return {
    lat: origin.lat + northKm / latKm,
    lng: origin.lng + eastKm / lngKm,
  }
}

function placeAt(id: string, name: string, point: { lat: number; lng: number }): Place {
  return { id, name, address: '', lat: point.lat, lng: point.lng }
}

// 三圓兩兩相交。圓心平均在三圈內。沒有任一圓心落在另外兩圈內。
function threeCircleJoinBodies(): { bodies: MatchJoinBody[]; origins: Circle[] } {
  const radiusKm = 0.64
  const sideKm = 1.5 * radiusKm
  const base = { lat: 24.8018, lng: 120.9717 }
  const pickups = [
    placeAt('tri-p-a', 'Tri A', base),
    placeAt('tri-p-b', 'Tri B', offsetKm(base, sideKm, 0)),
    placeAt('tri-p-c', 'Tri C', offsetKm(base, sideKm / 2, sideKm * Math.sqrt(3) / 2)),
  ]
  const destBase = PLACES.nthuGym
  const dropoffs = [
    destBase,
    placeAt('tri-d-b', 'Tri dest B', { lat: destBase.lat + 0.0004, lng: destBase.lng }),
    placeAt('tri-d-c', 'Tri dest C', { lat: destBase.lat, lng: destBase.lng + 0.0004 }),
  ]
  const ids = ['A', 'B', 'C'] as const
  const bodies = ids.map((id, index) => joinAt(id, pickups[index]!, dropoffs[index]!, 8))
  const origins = bodies.map((body) => body.routePage.originCircle)
  return { bodies, origins }
}

describe('join 幾何門', () => {
  let store: MatchStore

  beforeEach(() => {
    store = openMatchStore(':memory:')
  })

  afterEach(() => {
    store.close()
  })

  it('新竹走廊兩人 join 後仍 collecting，idle 到期才成交', async () => {
    const t0 = Date.parse('2026-09-20T00:00:00.000Z')
    await joinMatch(store, corridorJoin('A'), { nowMs: t0 })
    const record = await joinMatch(store, corridorJoin('B'), { nowMs: t0 + 1000 })
    expect(record.status).toBe('collecting')
    expect(record.joins.map((join) => join.username)).toEqual(['Yu', 'Lin'])
    const settled = await flushHold(store, { nowMs: t0 + 1000 + HOLD_IDLE_MS })
    expect(settled.status).toBe('settled')
    expect(settled.riders.map((rider) => rider.username)).toEqual(['Yu', 'Lin'])
  })

  it('任一端圈不合時自己開一團新的，原團不變', async () => {
    const first = await joinMatch(store, corridorJoin('A'))
    const farDest: Place = { id: 'far-d', name: 'Far dest', address: '', lat: 25.0674, lng: 121.6147 }
    const farPickup: Place = { id: 'far-p', name: 'Far pickup', address: '', lat: 25.0478, lng: 121.517 }

    const destMiss = await joinMatch(store, joinAt('B', PLACES.hsinchuBeida, farDest, 8))
    expect(destMiss.id).not.toBe(first.id)
    expect(destMiss.joins.map((join) => join.username)).toEqual(['Lin'])
    expect(readMatchById(store, first.id)).toEqual(first)

    const originMiss = await joinMatch(store, joinAt('C', farPickup, PLACES.nthuLibrary, 8))
    expect(originMiss.joins.map((join) => join.username)).toEqual(['Chiang'])
    expect(readMatchById(store, first.id)).toEqual(first)
  })

  it('三圓 groupHasCommonIntersection 為 false 且 commonMeetPoint 有值時仍可 join', async () => {
    const { bodies, origins } = threeCircleJoinBodies()
    expect(groupHasCommonIntersection(origins)).toBe(false)
    expect(commonMeetPoint(origins)).not.toBeNull()
    const dests = bodies.map((body) => body.routePage.destCircle)
    expect(commonMeetPoint(dests)).not.toBeNull()
    const planned = planShareRoute(
      bodies.map((body) => ({
        riderId: body.demand.id,
        pickup: body.routePage.pickup,
        dropoff: body.routePage.dropoff,
        originCircle: body.routePage.originCircle,
        destCircle: body.routePage.destCircle,
        maxWalkMin: body.routePage.maxWalkMin,
      })),
    )
    expect(planned).not.toBeNull()

    const t0 = Date.parse('2026-09-20T00:00:00.000Z')
    const first = await joinMatch(store, bodies[0]!, { nowMs: t0 })
    const second = bodies[1]!
    // 直接把第二人放進同一團（不走配對池），測第三人加入三圓的團。
    writeMatch(store, { ...first, joins: [bodies[0]!, second], riders: [], lastJoinAt: first.lastJoinAt })

    const record = await joinMatch(store, bodies[2]!, { nowMs: t0 + 2000 })
    expect(record.status).toBe('collecting')
    expect(record.joins).toHaveLength(3)
    expect(record.joins.map((join) => join.username)).toEqual(['Yu', 'Lin', 'Chiang'])
    const settled = await flushHold(store, { nowMs: t0 + 2000 + HOLD_IDLE_MS })
    expect(settled.status).toBe('settled')
    expect(settled.riders).toHaveLength(3)
    expect(settled.riders.map((rider) => rider.username)).toEqual(['Yu', 'Lin', 'Chiang'])
  })
})
