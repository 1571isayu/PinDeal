import { describe, expect, it } from 'vitest'
import { placesOf } from './components/RequirePlaces'
import { blankDemand, cloneHsinchuRider, cloneRider, PLACES } from './data'
import { runMatch, usernameForRider, type MatchSeed } from './engine/match'
import { parseDemand } from './engine/parse'
import { snapshotRoutePage } from './engine/routePage'
import { soloFareFromDemand } from './engine/taxiTariff'
import { userBookingView } from './geo'
import type { Place, RiderDemand } from './types'

// 搜尋到的地點：不在 data.ts 的 PLACES 裡。
const searchedPickup: Place = { id: 'g-search-1', name: 'Searched pickup', address: 'Road 1', lat: 24.8017, lng: 120.9716 }
const searchedDropoff: Place = { id: 'g-search-2', name: 'Searched dropoff', address: 'Road 2', lat: 24.7955, lng: 120.9924 }

describe('上下車點還沒選', () => {
  it('placesOf 丟錯：只能在 RequirePlaces 內使用', () => {
    expect(() => placesOf(blankDemand())).toThrow('places_not_set')
    expect(() => placesOf({ ...blankDemand(), origin: searchedPickup })).toThrow('places_not_set')
  })

  it('沒有地點時獨乘車資為 0，需求解析不丟錯', () => {
    expect(soloFareFromDemand(blankDemand())).toBe(0)
    expect(parseDemand(blankDemand())).toMatchObject({ origin: '', destination: '' })
  })
})

describe('上下車點存完整地點', () => {
  it('placesOf 回傳完整地點', () => {
    const demand = { ...blankDemand(), origin: searchedPickup, destination: searchedDropoff }
    expect(placesOf(demand)).toEqual({ origin: searchedPickup, destination: searchedDropoff })
  })

  it('搜尋到的地點不用先登記，也能算車資與路線', () => {
    const demand = { ...blankDemand(), origin: searchedPickup, destination: searchedDropoff }
    expect(soloFareFromDemand(demand)).toBeGreaterThanOrEqual(100)
    const view = userBookingView(searchedPickup, searchedDropoff)
    expect(view.origin).toEqual(searchedPickup)
    expect(view.polyline[0]).toEqual({ lat: searchedPickup.lat, lng: searchedPickup.lng })
  })

  it('demo 人設的地點就是 data.ts 的地點', () => {
    expect(cloneRider('A').origin).toEqual(PLACES.ntue)
  })
})

function seedWith(id: 'A' | 'B', demand: RiderDemand): MatchSeed {
  return {
    username: usernameForRider(id),
    demand,
    routePage: snapshotRoutePage({
      pickup: demand.origin!,
      dropoff: demand.destination!,
      soloDurationMin: 12,
      soloDistanceKm: 2.4,
      extraTimeMin: demand.maxDetourMin,
      maxWalkMin: demand.maxWalkMin,
      bags: demand.luggageCount,
      accessible: demand.accessibility,
      extraPay: demand.extraPay,
      notes: demand.rawText,
    }),
  }
}

describe('搜尋到的地點可以成團', () => {
  it('一人用搜尋到的地點，一人用 demo 人設，可以共乘', () => {
    const searched = { ...blankDemand('mia_01'), origin: searchedPickup, destination: searchedDropoff, maxWalkMin: 8 }
    const demo = { ...cloneHsinchuRider('A'), maxWalkMin: 8 }
    const record = runMatch([seedWith('A', searched), seedWith('B', demo)])
    expect(record.status).toBe('settled')
    expect(record.riders.every((rider) => rider.outcome === 'share')).toBe(true)
    expect(record.riders[0]?.structured.origin).toBe('Searched pickup')
  })
})
