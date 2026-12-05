import { describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../src/data.ts'
import { runMatch, usernameForRider, type MatchRecord } from '../src/engine/match.ts'
import { snapshotRoutePage } from '../src/engine/routePage.ts'
import { peerName, riderView } from './riderView.ts'

function seed(id: 'A' | 'B' | 'C' | 'D') {
  const demand = cloneHsinchuRider(id)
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

const settled: MatchRecord = { ...runMatch([seed('A'), seed('B'), seed('C')]), id: '7' }

describe('riderView 淺層', () => {
  it('自己的資料完整不變', () => {
    const view = riderView(settled, 'Lin')
    const mine = settled.riders.find((rider) => rider.username === 'Lin')
    expect(view.riders.find((rider) => rider.username === 'Lin')).toEqual(mine)
  })

  it('大小寫不分', () => {
    expect(riderView(settled, 'lin').riders.some((rider) => rider.username === 'Lin')).toBe(true)
  })

  it('團的共用資料保留：狀態、採用版本、走廊計畫', () => {
    const view = riderView(settled, 'Lin')
    expect(view).toMatchObject({ id: '7', status: settled.status, adopted: settled.adopted, sharePlan: settled.sharePlan })
  })

  it('不在團裡的人看不到任何人的私人資料', () => {
    const view = riderView(settled, 'stranger')
    expect(view.riders.every((rider) => rider.username.startsWith('peer-'))).toBe(true)
  })
})

describe('riderView 拿掉別人的資料', () => {
  const view = riderView(settled, 'Yu')
  const peers = view.riders.filter((rider) => rider.username !== 'Yu')

  it('帳號名稱換成團內代號', () => {
    expect(peers.map((rider) => rider.username)).toEqual(peers.map((rider) => peerName(rider.riderId)))
  })

  it('車資、分數、pitch、代理人對話都拿掉', () => {
    for (const peer of peers) {
      expect(peer).toMatchObject({ finalFare: 0, scoreV1: 0, scoreV2: 0, pitch: null, theater: [] })
      expect(peer.v1.fare).toBe(0)
      expect(peer.v2.fare).toBe(0)
    }
  })

  it('整趟共乘的總車資拿掉（不能用總額反推別人的車資）', () => {
    expect(settled.trip?.meter).toBeGreaterThan(0)
    const trip = riderView(settled, 'Yu').trip
    expect(trip?.meter).toBe(0)
    expect(trip?.vehicle).toBe(settled.trip?.vehicle)
  })

  it('需求、備註、行李都拿掉', () => {
    for (const peer of peers) {
      expect(peer.demand.rawText).toBe('')
      expect(peer.demand.origin).toBeNull()
      expect(peer.routePage.notes).toBe('')
      expect(peer.routePage.bags).toBe(0)
    }
  })

  it('門口換成走廊直線上的點：位置排序不變，但不是門口本身', async () => {
    const { projectOntoSegment } = await import('../src/engine/corridor.ts')
    const plan = settled.sharePlan!
    for (const peer of peers) {
      const original = settled.riders.find((rider) => rider.riderId === peer.riderId)!
      const door = original.routePage.pickup
      const sent = peer.routePage.pickup
      expect(sent.name).toBe('')
      expect(sent.address).toBe('')
      expect(projectOntoSegment(sent, plan.spineA, plan.spineB).tLine).toBeCloseTo(
        projectOntoSegment(door, plan.spineA, plan.spineB).tLine,
        9,
      )
      // 門口不在走廊直線上時，送出去的點跟門口不同。
      const offLine = Math.abs(sent.lat - door.lat) + Math.abs(sent.lng - door.lng)
      const doorOnLine = projectOntoSegment(door, plan.spineA, plan.spineB)
      const doorDistance = Math.abs(doorOnLine.lat - door.lat) + Math.abs(doorOnLine.lng - door.lng)
      if (doorDistance > 1e-9) expect(offLine).toBeGreaterThan(0)
    }
  })

  it('團內代號與結果保留（地圖要用）', () => {
    for (const peer of peers) {
      const original = settled.riders.find((rider) => rider.riderId === peer.riderId)!
      expect(peer.outcome).toBe(original.outcome)
      expect(peer.kicked).toBe(original.kicked)
    }
  })

  it('收人中的團：別人的加入資料也拿掉', () => {
    const collecting: MatchRecord = { ...settled, status: 'collecting', riders: [], sharePlan: null }
    const joins = riderView(collecting, 'Yu').joins
    expect(joins[0]?.username).toBe('Yu')
    expect(joins.slice(1).map((join) => join.username)).toEqual(['peer-B', 'peer-C'])
    expect(joins.slice(1).every((join) => join.routePage.pickup.lat === 0 && join.demand.rawText === '')).toBe(true)
  })
})

describe('riderView 不改變乘客的地圖', () => {
  it('每個人的付款／追蹤地圖：用完整資料與用 riderView 畫出來的一樣', async () => {
    const { bookingMapView } = await import('../src/engine/bookingMap.ts')
    const four: MatchRecord = { ...runMatch([seed('A'), seed('B'), seed('C'), seed('D')]), id: '8' }
    for (const rider of four.riders) {
      const origin = rider.routePage.pickup
      const dest = rider.routePage.dropoff
      const full = bookingMapView(four, rider.username, origin, dest)
      const redacted = bookingMapView(riderView(four, rider.username), rider.username, origin, dest)
      expect(redacted.stops).toEqual(full.stops)
      expect(redacted.boardOrder).toBe(full.boardOrder)
      expect(redacted.walkPolylines).toEqual(full.walkPolylines)
    }
  })
})
