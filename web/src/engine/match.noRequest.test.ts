import { describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../data'
import { judgeThread } from './judgeTheater'
import { pitchFromDemand, runMatch, usernameForRider, type MatchSeed } from './match'
import { parseDemand } from './parse'
import { snapshotRoutePage } from './routePage'

type DemandPatch = Partial<ReturnType<typeof cloneHsinchuRider>>

// 沒有備註、沒有勾選「Pay extra to stay on time」：乘客沒有寫出優先順序。
const SILENT: DemandPatch = { rawText: '', extraDemand: '', extraPay: false, priority: null }

function seedFrom(id: 'A' | 'B' | 'C' | 'D', patch: DemandPatch = {}): MatchSeed {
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

describe('優先順序只來自乘客自己填的資料', () => {
  it('沒有備註也沒有勾選時，priority 為 null', () => {
    expect(parseDemand({ ...cloneHsinchuRider('A'), ...SILENT }).priority).toBeNull()
  })

  it('勾選 Pay extra to stay on time 時為 time', () => {
    expect(parseDemand({ ...cloneHsinchuRider('B'), ...SILENT, extraPay: true }).priority).toBe('time')
  })

  it('備註不會被拿來猜優先順序：寫「想省時間」「便宜一點」都還是沒有特別', () => {
    expect(parseDemand({ ...cloneHsinchuRider('B'), ...SILENT, rawText: '想省時間' }).priority).toBeNull()
    expect(parseDemand({ ...cloneHsinchuRider('A'), ...SILENT, rawText: '便宜一點' }).priority).toBeNull()
  })

  it('乘客選的「我最在意」就是優先順序', () => {
    for (const priority of ['time', 'price', 'walk', 'direct'] as const) {
      expect(parseDemand({ ...cloneHsinchuRider('A'), ...SILENT, priority }).priority).toBe(priority)
    }
  })

  it('沒有優先順序時沒有 pitch', () => {
    expect(pitchFromDemand({ ...cloneHsinchuRider('C'), ...SILENT })).toBeNull()
  })
})

describe('runMatch：沒有要求的人不提出 pitch', () => {
  it('全部人都沒有要求時，v2 等於 v1，保留 v1', () => {
    const record = runMatch([seedFrom('A', SILENT), seedFrom('B', SILENT), seedFrom('C', SILENT)])
    expect(record.status).toBe('settled')
    expect(record.adopted).toBe('v1')
    for (const rider of record.riders) {
      expect(rider.pitch).toBeNull()
      expect(rider.pitchHeld).toBe(false)
      expect(rider.v2).toEqual(rider.v1)
      expect(rider.theater.join(' ')).toContain('You set no extra request')
    }
  })

  it('只有一人有要求時，只有他的 pitch，其他人保持 v1 條件', () => {
    const record = runMatch([seedFrom('A', { ...SILENT, extraPay: true }), seedFrom('B', SILENT), seedFrom('C', SILENT)])
    const yu = record.riders.find((rider) => rider.riderId === 'A')!
    const others = record.riders.filter((rider) => rider.riderId !== 'A')
    expect(yu.pitch).toMatchObject({ axis: 'ontime', give: 'fare' })
    expect(yu.v2.rideMin).toBeLessThan(yu.v1.rideMin)
    expect(yu.v2.fare).toBeGreaterThan(yu.v1.fare)
    for (const rider of others) {
      expect(rider.pitch).toBeNull()
      expect(rider.v2.walkMin).toBe(rider.v1.walkMin)
      expect(rider.v2.rideMin).toBe(rider.v1.rideMin)
      // Yu 多付的錢依比例分回，其他人少付。
      expect(rider.v2.fare).toBeLessThan(rider.v1.fare)
    }
    const v2Sum = record.riders.reduce((acc, rider) => acc + rider.v2.fare, 0)
    const v1Sum = record.riders.reduce((acc, rider) => acc + rider.v1.fare, 0)
    expect(v2Sum).toBe(v1Sum)
  })

  it('評審頁把沒有要求的人寫成 no request', () => {
    const record = runMatch([seedFrom('A', { ...SILENT, extraPay: true }), seedFrom('B', SILENT)])
    const blocks = judgeThread(record).filter((block) => block.kind === 'pitch')
    const silent = blocks.find((block) => block.kind === 'pitch' && block.letter === 'B')
    expect(silent && silent.kind === 'pitch' ? silent.label : '').toBe('Agent B · no request')
    expect(silent && silent.kind === 'pitch' ? silent.lines[0] : '').toBe('No pitch. Keep the v1 slice.')
  })
})
