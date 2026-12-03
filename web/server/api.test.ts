import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cloneRider } from '../src/data.ts'
import { usernameForRider, type MatchRecord } from '../src/engine/match.ts'
import { snapshotRoutePage, type MatchJoinBody } from '../src/engine/routePage.ts'
import { placeById } from '../src/geo.ts'
import type { RiderId } from '../src/types.ts'
import { createApi } from './api.ts'

let storageDir = ''
let server: Server
let base = ''

beforeEach(async () => {
  storageDir = mkdtempSync(path.join(tmpdir(), 'pindeal-api-'))
  const api = createApi({ storageDir, apiKey: '' })
  // 不是 API 的請求回 418，用來確認 api() 回傳 false。
  server = createServer((req, res) => {
    if (api(req, res)) return
    res.statusCode = 418
    res.end('not api')
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  rmSync(storageDir, { recursive: true, force: true })
})

function post(url: string, body: unknown): Promise<Response> {
  return fetch(`${base}${url}`, { method: 'POST', body: JSON.stringify(body) })
}

function joinBody(id: RiderId): MatchJoinBody {
  const demand = cloneRider(id)
  return {
    username: usernameForRider(id),
    demand,
    routePage: snapshotRoutePage({
      pickup: placeById(demand.originId),
      dropoff: placeById(demand.destinationId),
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

describe('createApi 淺層', () => {
  it('不是 /api 的請求交給下一個處理者', async () => {
    const res = await fetch(`${base}/login`)
    expect(res.status).toBe(418)
  })

  it('未知的 /api 路徑回 404', async () => {
    const res = await fetch(`${base}/api/nope`)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
  })
})

describe('createApi 登入', () => {
  it('demo 帳號登入成功，大小寫不分', async () => {
    const res = await post('/api/login', { username: 'yu' })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ username: 'Yu', riderId: 'A' })
  })

  it('不存在的帳號回 404', async () => {
    const res = await post('/api/login', { username: 'bob' })
    expect(res.status).toBe(404)
  })

  it('壞掉的 JSON 當成空帳號，回 404', async () => {
    const res = await fetch(`${base}/api/login`, { method: 'POST', body: '{oops' })
    expect(res.status).toBe(404)
  })
})

describe('createApi 配對流程', () => {
  it('一開始沒有人在等', async () => {
    const record = (await (await fetch(`${base}/api/match`)).json()) as MatchRecord
    expect(record.status).toBe('collecting')
    expect(record.joins).toEqual([])
  })

  it('四人加入後立刻成交，reset 後清空', async () => {
    let record: MatchRecord | null = null
    for (const id of ['A', 'B', 'C', 'D'] as const) {
      const res = await post('/api/match/join', joinBody(id))
      expect(res.status).toBe(200)
      record = (await res.json()) as MatchRecord
    }
    expect(record?.status).toBe('settled')
    expect(record?.riders).toHaveLength(4)

    expect((await post('/api/match/reset', {})).status).toBe(200)
    const after = (await (await fetch(`${base}/api/match`)).json()) as MatchRecord
    expect(after.status).toBe('collecting')
    expect(after.riders).toEqual([])
  })

  it('壞掉的加入請求回 400', async () => {
    const res = await fetch(`${base}/api/match/join`, { method: 'POST', body: '{oops' })
    expect(res.status).toBe(400)
  })
})
