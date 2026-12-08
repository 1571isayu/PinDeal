import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../src/data.ts'
import { usernameForRider, runMatch } from '../src/engine/match.ts'
import { isMatchReady } from '../src/engine/matchView.ts'
import { snapshotRoutePage, type MatchJoinBody } from '../src/engine/routePage.ts'
import type { RiderDemand, RiderId } from '../src/types.ts'
import { flushHold, joinMatch, readMatch, resetMatch, type TheaterRewriter, openMatchStore, type MatchStore, readMatchFor } from './matchStore.ts'
import { seedMatch } from './matchStore.testUtil.ts'
import { HOLD_IDLE_MS } from '../src/engine/hold.ts'

// 固定在台灣白天（14:00），避免夜間加成讓車資隨測試時間改變。
const DAY_MS = Date.parse('2026-09-20T06:00:00.000Z')

const T0 = Date.parse('2026-09-20T00:00:00.000Z')

function isoAt(ms: number): string {
  return new Date(ms).toISOString()
}

function pageFromDemand(
  demand: RiderDemand,
  pickup = demand.origin!,
  dropoff = demand.destination!,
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

function joinBody(
  id: RiderId,
  routePage = pageFromDemand(cloneHsinchuRider(id)),
): MatchJoinBody {
  const demand = cloneHsinchuRider(id)
  return { username: usernameForRider(id), demand, routePage }
}

function farJoin(id: RiderId): MatchJoinBody {
  const demand = { ...cloneHsinchuRider(id), maxWalkMin: 8 }
  return {
    username: usernameForRider(id),
    demand,
    routePage: snapshotRoutePage({
      pickup: { id: 'far-p', name: 'Far pickup', address: '', lat: 25.0478, lng: 121.517 },
      dropoff: { id: 'far-d', name: 'Far dest', address: '', lat: 25.0674, lng: 121.6147 },
      soloDurationMin: 25,
      soloDistanceKm: 8,
      extraTimeMin: demand.maxDetourMin,
      maxWalkMin: 8,
      bags: demand.luggageCount,
      accessible: demand.accessibility,
      extraPay: demand.extraPay,
      notes: demand.rawText,
    }),
  }
}

describe('matchStore', () => {
  let store: MatchStore

  beforeEach(() => {
    store = openMatchStore(':memory:')
  })

  afterEach(() => {
    store.close()
  })

  it('無檔時回空的 collecting，且不寫真實團檔', () => {
    const record = readMatch(store)
    expect(record).toEqual({
      id: '',
      status: 'collecting',
      adopted: 'solo',
      joins: [],
      riders: [],
      sharePlan: null,
      lastJoinAt: null,
      openedAt: null,
      holdMode: 'real',
      trip: null,
    })
    expect((store.prepare('SELECT COUNT(*) AS n FROM matches').get() as { n: number }).n).toBe(0)
  })

  it('1 人 join 是 collecting，只存 joins，不寫空白 rider', async () => {
    const body = joinBody('A')
    const record = await joinMatch(store, body, { nowMs: T0 })
    expect(record.status).toBe('collecting')
    expect(record.adopted).toBe('solo')
    expect(record.riders).toEqual([])
    expect(record.sharePlan).toBeNull()
    expect(record.lastJoinAt).toBe(isoAt(T0))
    expect(record.joins).toEqual([body])
    const saved = readMatch(store)
    expect(saved.riders).toEqual([])
    expect(saved.joins).toHaveLength(1)
    expect(JSON.stringify(saved)).not.toContain('"finalFare": 0')
    expect(JSON.stringify(saved)).not.toContain('"scoreV1": 0')
    expect(saved.joins[0]?.routePage.notes).toBe(body.routePage.notes)
    expect(saved.joins[0]?.routePage.originCircle).toEqual(body.routePage.originCircle)
  })

  it('舊 collecting 空白 riders 讀檔時升成 joins 並丟掉 riders', () => {
    seedMatch(store, ({
        id: 'current',
        status: 'collecting',
        adopted: 'solo',
        riders: [
          {
            username: 'Yu',
            riderId: 'A',
            demand: cloneHsinchuRider('A'),
            routePage: pageFromDemand(cloneHsinchuRider('A')),
            v1: { walkMin: 0, rideMin: 0, fare: 0, soloFare: 0, soloRideMin: 0, accessible: true, luggageOk: true },
            finalFare: 0,
          },
        ],
      }),
    )
    const record = readMatch(store)
    expect(record.status).toBe('collecting')
    expect(record.joins).toHaveLength(1)
    expect(record.joins[0]?.username).toBe('Yu')
    expect(record.joins[0]?.routePage.originCircle).toEqual(pageFromDemand(cloneHsinchuRider('A')).originCircle)
    expect(record.riders).toEqual([])
    expect(record.sharePlan).toBeNull()
    expect(record.lastJoinAt).toEqual(expect.any(String))
    expect(Number.isNaN(Date.parse(record.lastJoinAt!))).toBe(false)
  })

  it('2 人兩端圈有交集仍 collecting，lastJoinAt 為第 2 人時間', async () => {
    await joinMatch(store, joinBody('A'), { nowMs: T0 })
    const record = await joinMatch(store, joinBody('B'), { nowMs: T0 + 1000 })
    expect(record.status).toBe('collecting')
    expect(record.riders).toEqual([])
    expect(record.joins).toHaveLength(2)
    expect(record.joins.map((join) => join.username)).toEqual(['Yu', 'Lin'])
    expect(record.lastJoinAt).toBe(isoAt(T0 + 1000))
  })

  it('collecting 團 2 人再加入第 3 人仍 collecting', async () => {
    await joinMatch(store, joinBody('A'), { nowMs: T0 })
    await joinMatch(store, joinBody('B'), { nowMs: T0 + 1000 })
    const record = await joinMatch(store, joinBody('C'), { nowMs: T0 + 2000 })
    expect(record.status).toBe('collecting')
    expect(record.riders).toEqual([])
    expect(record.joins).toHaveLength(3)
    expect(record.joins.map((join) => join.username)).toEqual(['Yu', 'Lin', 'Chiang'])
    expect(record.lastJoinAt).toBe(isoAt(T0 + 2000))
  })

  it('同帳號再 join 更新內容但不重設 lastJoinAt', async () => {
    const first = await joinMatch(store, joinBody('A'), { nowMs: T0 })
    const again = joinBody('A')
    again.routePage = { ...again.routePage, notes: 'updated notes' }
    const record = await joinMatch(store, again, { nowMs: T0 + 4000 })
    expect(record.status).toBe('collecting')
    expect(record.joins).toHaveLength(1)
    expect(record.joins[0]?.routePage.notes).toBe('updated notes')
    expect(record.lastJoinAt).toBe(first.lastJoinAt)
    expect(record.lastJoinAt).toBe(isoAt(T0))
  })

  it('圈不合時自己開新團；原團不變，原團的時鐘不重設', async () => {
    const first = await joinMatch(store, joinBody('A'), { nowMs: T0 })
    const far = await joinMatch(store, farJoin('B'), { nowMs: T0 + 4000 })
    expect(far.id).not.toBe(first.id)
    expect(readMatchFor(store, 'Yu')).toEqual(first)
    expect(readMatchFor(store, 'Yu')?.lastJoinAt).toBe(isoAt(T0))
  })

  it('已成交的同一帳號再 join 開新團，不報 match_full', async () => {
    const four = runMatch(
      (['A', 'B', 'C', 'D'] as const).map((id) => ({
        username: usernameForRider(id),
        demand: cloneHsinchuRider(id),
        routePage: pageFromDemand(cloneHsinchuRider(id)),
      })), DAY_MS)
    seedMatch(store, (four))
    const again = joinBody('A')
    again.routePage = { ...again.routePage, notes: 'new dropoff run' }
    const record = await joinMatch(store, again, { nowMs: T0 })
    expect(record.status).toBe('collecting')
    expect(record.riders).toEqual([])
    expect(record.joins).toHaveLength(1)
    expect(record.joins[0]?.username).toBe('Yu')
    expect(record.joins[0]?.routePage.notes).toBe('new dropoff run')
    expect(record.lastJoinAt).toBe(isoAt(T0))
  })

  it('已 settled 再 join 開新團，只帶這一筆', async () => {
    const settled = runMatch([
      { username: 'Yu', demand: cloneHsinchuRider('A'), routePage: pageFromDemand(cloneHsinchuRider('A')) },
      { username: 'Lin', demand: cloneHsinchuRider('B'), routePage: pageFromDemand(cloneHsinchuRider('B')) },
    ], DAY_MS)
    seedMatch(store, (settled))
    expect(readMatch(store).status).toBe('settled')
    const next = await joinMatch(store, joinBody('C'), { nowMs: T0 })
    expect(next.status).toBe('collecting')
    expect(next.riders).toEqual([])
    expect(next.joins).toHaveLength(1)
    expect(next.joins[0]?.username).toBe('Chiang')
    expect(next.joins[0]?.routePage).toEqual(joinBody('C').routePage)
    expect(next.lastJoinAt).toBe(isoAt(T0))
  })

  it('四人在同一 idle 內依序 join：第 1–3 人 collecting，第 4 人成交', async () => {
    const first = await joinMatch(store, joinBody('A'), { nowMs: T0 })
    expect(first.status).toBe('collecting')
    const second = await joinMatch(store, joinBody('B'), { nowMs: T0 + 1000 })
    expect(second.status).toBe('collecting')
    expect(second.riders).toEqual([])
    const third = await joinMatch(store, joinBody('C'), { nowMs: T0 + 2000 })
    expect(third.status).toBe('collecting')
    expect(third.joins).toHaveLength(3)
    expect(third.riders).toEqual([])
    const engine = runMatch(
      (['A', 'B', 'C', 'D'] as const).map((id) => ({
        username: usernameForRider(id),
        demand: cloneHsinchuRider(id),
        routePage: pageFromDemand(cloneHsinchuRider(id)),
      })), DAY_MS)
    const fourth = await joinMatch(store, joinBody('D'), { nowMs: T0 + 3000 })
    expect(fourth.status).toBe(engine.status)
    expect(['settled', 'solo']).toContain(fourth.status)
    expect(fourth.riders).toHaveLength(4)
    expect(fourth.riders.map((rider) => rider.username)).toEqual(['Yu', 'Lin', 'Chiang', 'Yang'])
    expect(fourth.lastJoinAt).toBeNull()
  })

  it('reset 刪掉全部的團並回空 collecting', async () => {
    await joinMatch(store, joinBody('A'))
    expect(readMatch(store).joins).toHaveLength(1)
    resetMatch(store)
    expect((store.prepare('SELECT COUNT(*) AS n FROM matches').get() as { n: number }).n).toBe(0)
    expect(readMatch(store).status).toBe('collecting')
    expect(readMatch(store).riders).toEqual([])
  })

  it('有 key 時只覆寫 theater，成交欄位仍跟 runMatch', async () => {
    await joinMatch(store, joinBody('A'), { nowMs: T0 })
    await joinMatch(store, joinBody('B'), { nowMs: T0 + 1000 })
    await joinMatch(store, joinBody('C'), { nowMs: T0 + 2000 })
    const engine = runMatch(
      (['A', 'B', 'C', 'D'] as const).map((id) => ({
        username: usernameForRider(id),
        demand: cloneHsinchuRider(id),
        routePage: pageFromDemand(cloneHsinchuRider(id)),
      })), DAY_MS)
    const rewriteTheaters: TheaterRewriter = async (_apiKey, riders) => {
      expect(riders[0]?.userPrompt).toContain(`fare=${engine.riders[0]?.finalFare}`)
      expect(riders[0]?.userPrompt).toContain('Rewrite theater from the adopted offer')
      expect(riders[0]?.userPrompt).not.toContain('Score offer v2')
      return riders.map((rider) => [
        `Rewritten line for ${rider.username}`,
        'Walls stay with the host.',
        'Your fare is NT$1.',
      ])
    }
    const record = await joinMatch(store, joinBody('D'), {
      apiKey: 'test-key',
      rewriteTheaters,
      nowMs: T0 + 3000,
    })
    expect(record.status).toBe(engine.status)
    expect(record.adopted).toBe(engine.adopted)
    for (const [index, rider] of record.riders.entries()) {
      const raw = engine.riders[index]
      expect(rider.finalFare).toBe(raw?.finalFare)
      expect(rider.finalWalkMin).toBe(raw?.finalWalkMin)
      expect(rider.finalRideMin).toBe(raw?.finalRideMin)
      expect(rider.scoreV1).toBe(raw?.scoreV1)
      expect(rider.scoreV2).toBe(raw?.scoreV2)
      expect(rider.pitch).toEqual(raw?.pitch)
      expect(rider.kicked).toBe(raw?.kicked)
      expect(rider.theater[0]).toBe(`Rewritten line for ${rider.username}`)
      expect(rider.theater).not.toEqual(raw?.theater)
    }
  })

  it('無 key 時不呼叫潤稿', async () => {
    let called = false
    const rewriteTheaters: TheaterRewriter = async () => {
      called = true
      return []
    }
    await joinMatch(store, joinBody('A'), { rewriteTheaters, nowMs: T0 })
    await joinMatch(store, joinBody('B'), { rewriteTheaters, nowMs: T0 + 1000 })
    await joinMatch(store, joinBody('C'), { rewriteTheaters, nowMs: T0 + 2000 })
    await joinMatch(store, joinBody('D'), { rewriteTheaters, nowMs: T0 + 3000 })
    expect(called).toBe(false)
  })

  it('t=0 join Yu，閒置時間到之前 flush 仍 collecting', async () => {
    await joinMatch(store, joinBody('A'), { nowMs: T0 })
    const record = await flushHold(store, { nowMs: T0 + HOLD_IDLE_MS - 1 })
    expect(record.status).toBe('collecting')
    expect(record.joins).toHaveLength(1)
    expect(record.riders).toEqual([])
    expect(record.lastJoinAt).toBe(isoAt(T0))
  })

  it('t=0 join Yu，閒置時間到 flush 成一人 solo，可進 Pay', async () => {
    await joinMatch(store, joinBody('A'), { nowMs: T0 })
    const solo = runMatch([
      { username: 'Yu', demand: cloneHsinchuRider('A'), routePage: pageFromDemand(cloneHsinchuRider('A')) },
    ], DAY_MS)
    const record = await flushHold(store, { nowMs: T0 + HOLD_IDLE_MS })
    expect(record.status).toBe('solo')
    expect(record.riders).toHaveLength(1)
    expect(record.riders[0]?.username).toBe('Yu')
    expect(record.riders[0]?.finalFare).toBe(solo.riders[0]?.finalFare)
    expect(record.lastJoinAt).toBeNull()
    expect(isMatchReady(record, 'Yu')).toBe(true)
  })

  it('Yu 後 Lin 在 t=1000，再閒置到期 flush 對兩人 runMatch', async () => {
    await joinMatch(store, joinBody('A'), { nowMs: T0 })
    await joinMatch(store, joinBody('B'), { nowMs: T0 + 1000 })
    const engine = runMatch([
      { username: 'Yu', demand: cloneHsinchuRider('A'), routePage: pageFromDemand(cloneHsinchuRider('A')) },
      { username: 'Lin', demand: cloneHsinchuRider('B'), routePage: pageFromDemand(cloneHsinchuRider('B')) },
    ], DAY_MS)
    const stillOpen = await flushHold(store, { nowMs: T0 + 1000 + HOLD_IDLE_MS - 1 })
    expect(stillOpen.status).toBe('collecting')
    const record = await flushHold(store, { nowMs: T0 + 1000 + HOLD_IDLE_MS })
    expect(record.status).toBe(engine.status)
    expect(['settled', 'solo']).toContain(record.status)
    expect(record.riders).toHaveLength(2)
    expect(record.riders.map((rider) => rider.username)).toEqual(['Yu', 'Lin'])
    expect(record.riders[0]?.finalFare).toBe(engine.riders[0]?.finalFare)
  })

  it('圈不合不重設時鐘，閒置時間到 flush 仍只結 Yu', async () => {
    const first = await joinMatch(store, joinBody('A'), { nowMs: T0 })
    await joinMatch(store, farJoin('B'), { nowMs: T0 + 4000 })
    expect(readMatchFor(store, 'Yu')?.lastJoinAt).toBe(first.lastJoinAt)
    const record = await flushHold(store, { nowMs: T0 + HOLD_IDLE_MS })
    expect(record.status).toBe('solo')
    expect(record.riders).toHaveLength(1)
    expect(record.riders[0]?.username).toBe('Yu')
  })

  it('兩人 idle 到期後第 3 人開新團', async () => {
    await joinMatch(store, joinBody('A'), { nowMs: T0 })
    await joinMatch(store, joinBody('B'), { nowMs: T0 + 1000 })
    const chiang = await joinMatch(store, joinBody('C'), { nowMs: T0 + 1000 + HOLD_IDLE_MS })
    expect(chiang.status).toBe('collecting')
    expect(chiang.joins).toHaveLength(1)
    expect(chiang.joins[0]?.username).toBe('Chiang')
    expect(chiang.riders).toEqual([])
    expect(readMatch(store).joins.map((join) => join.username)).toEqual(['Chiang'])
  })

  it('搜尋到的地點（不在 data.ts 裡）直接存在需求裡，flushHold 可 settle', async () => {
    const osmDrop = {
      id: 'osm-228325815',
      name: 'National Tsing Hua University',
      address: 'Guangfu Rd, East Dist, Hsinchu',
      lat: 24.7916987,
      lng: 120.9924295,
    }
    const demand = { ...cloneHsinchuRider('D'), destination: osmDrop }
    seedMatch(store, ({
        id: 'current',
        status: 'collecting',
        adopted: 'solo',
        joins: [
          {
            username: 'Yang',
            demand,
            routePage: pageFromDemand(demand, demand.origin!, osmDrop),
          },
        ],
        riders: [],
        sharePlan: null,
        lastJoinAt: isoAt(T0),
      }),
    )
    const record = await flushHold(store, { nowMs: T0 + HOLD_IDLE_MS })
    expect(record.status).toBe('solo')
    expect(record.riders).toHaveLength(1)
    expect(record.riders[0]?.username).toBe('Yang')
    expect(record.riders[0]?.demand.destination?.name).toBe('National Tsing Hua University')
  })

  it('4 人 collecting 舊檔 flush 先成交', async () => {
    const joins = (['A', 'B', 'C', 'D'] as const).map((id) => joinBody(id))
    seedMatch(store, ({
        id: 'current',
        status: 'collecting',
        adopted: 'solo',
        joins,
        riders: [],
        sharePlan: null,
        lastJoinAt: isoAt(T0),
      }),
    )
    const record = await flushHold(store, { nowMs: T0 })
    expect(['settled', 'solo']).toContain(record.status)
    expect(record.riders).toHaveLength(4)
    expect(record.riders.map((rider) => rider.username)).toEqual(['Yu', 'Lin', 'Chiang', 'Yang'])
    expect(readMatch(store).status).toBe(record.status)
  })
})
