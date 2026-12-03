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

function postAuth(url: string, body: unknown, token = ''): Promise<Response> {
  return fetch(`${base}${url}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  })
}

async function tokenFor(username: string, password = ''): Promise<string> {
  const res = await post('/api/login', { username, password })
  return ((await res.json()) as { token: string }).token
}

describe('createApi 登入', () => {
  it('demo 帳號不填密碼可以登入，大小寫不分，回傳 token', async () => {
    const res = await post('/api/login', { username: 'yu', password: '' })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { token: string; username: string; isDemo: boolean }
    expect(body).toMatchObject({ username: 'Yu', isDemo: true })
    expect(body.token).toMatch(/^[0-9a-f]{64}$/)
  })

  it('不存在的帳號回 401', async () => {
    const res = await post('/api/login', { username: 'bob', password: 'secret123' })
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'bad_login' })
  })

  it('壞掉的 JSON 回 401', async () => {
    const res = await fetch(`${base}/api/login`, { method: 'POST', body: '{oops' })
    expect(res.status).toBe(401)
  })
})

describe('createApi 註冊與登出', () => {
  it('註冊成功後直接登入，可以用密碼再登入', async () => {
    const res = await post('/api/register', { username: 'mia_01', password: 'secret123' })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ username: 'mia_01', isDemo: false })
    expect((await post('/api/login', { username: 'mia_01', password: 'secret123' })).status).toBe(200)
    expect((await post('/api/login', { username: 'mia_01', password: 'wrongpass' })).status).toBe(401)
  })

  it('註冊錯誤：格式回 400，重複回 409', async () => {
    expect((await post('/api/register', { username: 'ab', password: 'secret123' })).status).toBe(400)
    expect((await post('/api/register', { username: 'mia_01', password: 'short' })).status).toBe(400)
    await post('/api/register', { username: 'mia_01', password: 'secret123' })
    const dup = await post('/api/register', { username: 'mia_01', password: 'secret123' })
    expect(dup.status).toBe(409)
    expect(await dup.json()).toEqual({ error: 'username_taken' })
  })

  it('/api/me 用 token 查帳號；登出後 token 失效', async () => {
    const token = await tokenFor('Chiang')
    const me = await fetch(`${base}/api/me`, { headers: { Authorization: `Bearer ${token}` } })
    expect(await me.json()).toEqual({ username: 'Chiang', isDemo: true, lastSetup: null })
    await postAuth('/api/logout', {}, token)
    const after = await fetch(`${base}/api/me`, { headers: { Authorization: `Bearer ${token}` } })
    expect(after.status).toBe(401)
  })
})

describe('createApi 配對流程', () => {
  it('一開始沒有人在等', async () => {
    const record = (await (await fetch(`${base}/api/match`)).json()) as MatchRecord
    expect(record.status).toBe('collecting')
    expect(record.joins).toEqual([])
  })

  it('沒有登入不能加入', async () => {
    const res = await post('/api/match/join', joinBody('A'))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'not_logged_in' })
  })

  it('帳號名稱來自 token，不是 body', async () => {
    const token = await tokenFor('Lin')
    // body 假冒 Yu，伺服器仍記成 Lin。
    const res = await postAuth('/api/match/join', joinBody('A'), token)
    const record = (await res.json()) as MatchRecord
    expect(record.joins.map((join) => join.username)).toEqual(['Lin'])
  })

  it('新註冊的帳號可以跟 demo 帳號同一團', async () => {
    const reg = await post('/api/register', { username: 'mia_01', password: 'secret123' })
    const miaToken = ((await reg.json()) as { token: string }).token
    await postAuth('/api/match/join', joinBody('A'), miaToken)
    let record: MatchRecord | null = null
    for (const id of ['B', 'C', 'D'] as const) {
      const res = await postAuth('/api/match/join', joinBody(id), await tokenFor(usernameForRider(id)))
      expect(res.status).toBe(200)
      record = (await res.json()) as MatchRecord
    }
    expect(record?.status).toBe('settled')
    // 團內代號依加入順序：第一個加入的 mia_01 是 A。
    expect(record?.riders.find((rider) => rider.username === 'mia_01')?.riderId).toBe('A')
  })

  it('一般帳號加入後，/api/me 帶回上次的設定；demo 帳號不記', async () => {
    const reg = await post('/api/register', { username: 'mia_01', password: 'secret123' })
    const miaToken = ((await reg.json()) as { token: string }).token
    const before = await fetch(`${base}/api/me`, { headers: { Authorization: `Bearer ${miaToken}` } })
    expect(((await before.json()) as { lastSetup: unknown }).lastSetup).toBeNull()

    const body = joinBody('C')
    await postAuth('/api/match/join', body, miaToken)
    const after = await fetch(`${base}/api/me`, { headers: { Authorization: `Bearer ${miaToken}` } })
    const { lastSetup } = (await after.json()) as {
      lastSetup: { demand: { maxWalkMin: number }; pickup: { id: string }; dropoff: { id: string } }
    }
    expect(lastSetup.demand.maxWalkMin).toBe(body.demand.maxWalkMin)
    expect(lastSetup.pickup.id).toBe(body.routePage.pickup.id)
    expect(lastSetup.dropoff.id).toBe(body.routePage.dropoff.id)

    const yuToken = await tokenFor('Yu')
    await postAuth('/api/match/join', joinBody('A'), yuToken)
    const yu = await fetch(`${base}/api/me`, { headers: { Authorization: `Bearer ${yuToken}` } })
    expect(((await yu.json()) as { lastSetup: unknown }).lastSetup).toBeNull()
  })

  it('加入失敗時不記住設定', async () => {
    const reg = await post('/api/register', { username: 'mia_01', password: 'secret123' })
    const miaToken = ((await reg.json()) as { token: string }).token
    await fetch(`${base}/api/match/join`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${miaToken}` },
      body: '{oops',
    })
    const me = await fetch(`${base}/api/me`, { headers: { Authorization: `Bearer ${miaToken}` } })
    expect(((await me.json()) as { lastSetup: unknown }).lastSetup).toBeNull()
  })

  it('四人加入後立刻成交，reset 後清空', async () => {
    let record: MatchRecord | null = null
    for (const id of ['A', 'B', 'C', 'D'] as const) {
      const res = await postAuth('/api/match/join', joinBody(id), await tokenFor(usernameForRider(id)))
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
    const token = await tokenFor('Yu')
    const res = await fetch(`${base}/api/match/join`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: '{oops',
    })
    expect(res.status).toBe(400)
  })
})
