import { describe, expect, it } from 'vitest'
import { cloneRider } from '../data'
import { hitsWall, removeRider, runMatch, usernameForRider, type MatchSeed } from './match'
import { snapshotRoutePage } from './routePage'

function seedFrom(id: 'A' | 'B' | 'C' | 'D'): MatchSeed {
  const demand = cloneRider(id)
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

const four = runMatch([seedFrom('A'), seedFrom('B'), seedFrom('C'), seedFrom('D')])
const two = runMatch([seedFrom('A'), seedFrom('B')])

describe('removeRider 淺層', () => {
  it('拿掉的人不在 riders 與 joins 裡，大小寫不分', () => {
    const next = removeRider(four, 'lin')
    expect(next.riders.map((rider) => rider.username)).not.toContain('Lin')
    expect(next.joins.map((join) => join.username)).not.toContain('Lin')
    expect(next.riders).toHaveLength(3)
  })

  it('不在團裡的人：團不變（人數一樣）', () => {
    expect(removeRider(four, 'nobody').riders).toHaveLength(4)
  })

  it('其他人的團內代號不變', () => {
    const next = removeRider(four, 'Lin')
    expect(next.riders.map((rider) => rider.riderId)).toEqual(
      four.riders.filter((rider) => rider.username !== 'Lin').map((rider) => rider.riderId),
    )
  })
})

describe('removeRider 剩下的人重算', () => {
  it('4 人拿掉 1 人：剩 3 人共乘，總額照剩下的人重算', () => {
    expect(four.status).toBe('settled')
    const next = removeRider(four, 'Lin')
    expect(next.status).toBe('settled')
    const sharing = next.riders.filter((rider) => rider.outcome === 'share')
    expect(sharing).toHaveLength(3)
    const pot = Math.round(0.72 * sharing.reduce((acc, rider) => acc + rider.v1.soloFare, 0))
    expect(sharing.reduce((acc, rider) => acc + rider.finalFare, 0)).toBe(pot)
  })

  it('走廊計畫裡沒有拿掉的人', () => {
    const next = removeRider(four, 'Lin')
    const linId = four.riders.find((rider) => rider.username === 'Lin')!.riderId
    expect(next.sharePlan?.byRider[linId]).toBeUndefined()
  })

  it('重算後仍符合每個人的牆', () => {
    const next = removeRider(four, 'Lin')
    for (const rider of next.riders.filter((item) => item.outcome === 'share')) {
      const offer = { ...rider.v1, walkMin: rider.finalWalkMin, rideMin: rider.finalRideMin, fare: rider.finalFare }
      expect(
        hitsWall(offer, {
          maxWalkMin: rider.routePage.maxWalkMin,
          maxDetourMin: rider.routePage.extraTimeMin,
          accessibility: rider.routePage.accessible,
          luggageCount: rider.routePage.bags,
        }),
      ).toBe(false)
    }
  })

  it('代理人對話跟著新的結果重寫', () => {
    const next = removeRider(four, 'Lin')
    for (const rider of next.riders) expect(rider.theater.join(' ')).toContain(`NT$${rider.finalFare}`)
  })

  it('2 人拿掉 1 人：剩下的人改成獨乘', () => {
    expect(two.status).toBe('settled')
    const next = removeRider(two, 'Yu')
    expect(next.status).toBe('solo')
    expect(next.sharePlan).toBeNull()
    expect(next.riders).toHaveLength(1)
    expect(next.riders[0]).toMatchObject({ outcome: 'solo', finalFare: next.riders[0]!.v1.soloFare })
  })
})
