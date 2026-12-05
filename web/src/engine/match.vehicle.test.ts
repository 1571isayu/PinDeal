import { describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../data'
import { runMatch, usernameForRider, type MatchSeed } from './match'
import { snapshotRoutePage } from './routePage'

function seedFrom(id: 'A' | 'B' | 'C' | 'D', patch: Partial<ReturnType<typeof cloneHsinchuRider>> = {}): MatchSeed {
  const demand = { ...cloneHsinchuRider(id), ...patch }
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

describe('runMatch 車子條件', () => {
  it('demo 四人行李共 2 件，一台一般計程車放得下', () => {
    const record = runMatch([seedFrom('A'), seedFrom('B'), seedFrom('C'), seedFrom('D')])
    expect(record.status).toBe('settled')
    expect(record.trip?.vehicle).toBe('standard')
    expect(record.riders.every((rider) => !rider.kicked)).toBe(true)
  })

  it('行李放不下時，後加入的人改自己搭', () => {
    const record = runMatch([seedFrom('A', { luggageCount: 1 }), seedFrom('B', { luggageCount: 1 }), seedFrom('C')])
    const chiang = record.riders.find((rider) => rider.username === 'Chiang')!
    expect(chiang.kicked).toBe(true)
    expect(chiang.outcome).toBe('solo')
    expect(chiang.finalFare).toBe(chiang.v1.soloFare)
    expect(record.riders.filter((rider) => rider.outcome === 'share')).toHaveLength(2)
  })

  it('有人要輪椅位時叫無障礙計程車，v1 的車符合他的需求', () => {
    const record = runMatch([seedFrom('A', { accessibility: true }), seedFrom('B'), seedFrom('D')])
    expect(record.trip?.vehicle).toBe('accessible')
    const yu = record.riders.find((rider) => rider.username === 'Yu')!
    expect(yu.v1.accessible).toBe(true)
    expect(yu.outcome).toBe('share')
  })

  it('無障礙計程車只放 1 件行李：帶 2 件的人改自己搭', () => {
    const record = runMatch([seedFrom('A', { accessibility: true }), seedFrom('B'), seedFrom('C')])
    expect(record.trip?.vehicle).toBe('accessible')
    expect(record.riders.find((rider) => rider.username === 'Chiang')?.kicked).toBe(true)
  })

  it('兩位要輪椅位：後加入的人改自己搭', () => {
    const record = runMatch([seedFrom('A', { accessibility: true }), seedFrom('B', { accessibility: true }), seedFrom('D')])
    expect(record.riders.find((rider) => rider.username === 'Lin')?.kicked).toBe(true)
    expect(record.riders.find((rider) => rider.username === 'Yu')?.outcome).toBe('share')
  })

  it('車資不因車種改變：無障礙計程車與一般計程車同價', () => {
    const plain = runMatch([seedFrom('A'), seedFrom('B'), seedFrom('D')])
    const wheel = runMatch([seedFrom('A', { accessibility: true }), seedFrom('B'), seedFrom('D')])
    expect(wheel.trip?.meter).toBe(plain.trip?.meter)
  })
})
