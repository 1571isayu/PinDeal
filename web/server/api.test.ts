import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../src/data.ts'
import { usernameForRider, type MatchRecord } from '../src/engine/match.ts'
import { snapshotRoutePage, type MatchJoinBody } from '../src/engine/routePage.ts'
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
    const token = await tokenFor('Isa')
    const me = await fetch(`${base}/api/me`, { headers: { Authorization: `Bearer ${token}` } })
    expect(await me.json()).toEqual({ username: 'Isa', isDemo: true, lastSetup: null })
    await postAuth('/api/logout', {}, token)
    const after = await fetch(`${base}/api/me`, { headers: { Authorization: `Bearer ${token}` } })
    expect(after.status).toBe(401)
  })
})

describe('createApi 配對流程', () => {
  it('沒有登入不能看配對', async () => {
    expect((await fetch(`${base}/api/match`)).status).toBe(401)
  })

  it('還沒加入任何團時，回空的 collecting 團', async () => {
    const token = await tokenFor('Yu')
    const res = await fetch(`${base}/api/match`, { headers: { Authorization: `Bearer ${token}` } })
    const record = (await res.json()) as MatchRecord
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

  it('步行圈由伺服器重算：要輪椅位的人送來步行 10 分，仍記成 0', async () => {
    const body = joinBody('A')
    body.routePage = { ...body.routePage, accessible: true, maxWalkMin: 10 }
    const res = await postAuth('/api/match/join', body, await tokenFor('Yu'))
    const record = (await res.json()) as MatchRecord
    expect(record.joins[0]?.routePage.maxWalkMin).toBe(0)
    expect(record.joins[0]?.routePage.originCircle.radiusKm).toBe(0)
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
    // 回給 Maggie 的資料看不到 mia_01 的帳號名稱。
    expect(record?.riders.some((rider) => rider.username === 'mia_01')).toBe(false)
    const mine = await fetch(`${base}/api/match`, { headers: { Authorization: `Bearer ${miaToken}` } })
    const own = (await mine.json()) as MatchRecord
    expect(own.riders.find((rider) => rider.username === 'mia_01')?.riderId).toBe('A')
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

    expect((await post('/api/match/reset', {})).status).toBe(403)
    expect((await postAuth('/api/match/reset', {}, await tokenFor('Yu'))).status).toBe(200)
    const after = (await (await fetch(`${base}/api/match/judge`)).json()) as MatchRecord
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

describe('createApi 多團與隱私', () => {
  async function joinAs(id: RiderId): Promise<{ token: string; record: MatchRecord }> {
    const token = await tokenFor(usernameForRider(id))
    const res = await postAuth('/api/match/join', joinBody(id), token)
    return { token, record: (await res.json()) as MatchRecord }
  }

  async function matchOf(token: string): Promise<MatchRecord> {
    return (await (await fetch(`${base}/api/match`, { headers: { Authorization: `Bearer ${token}` } })).json()) as MatchRecord
  }

  it('新的一團開始後，已成交的人仍看得到自己的結果', async () => {
    const a = await joinAs('A')
    const b = await joinAs('B')
    const c = await joinAs('C')
    const d = await joinAs('D')
    expect(d.record.status).toBe('settled')
    // 新註冊的人開一團新的。
    const reg = await post('/api/register', { username: 'mia_01', password: 'secret123' })
    const miaToken = ((await reg.json()) as { token: string }).token
    const mia = (await (await postAuth('/api/match/join', joinBody('A'), miaToken)).json()) as MatchRecord
    expect(mia.status).toBe('collecting')
    expect(mia.id).not.toBe(d.record.id)
    // 第一團的人仍拿到第一團的成交結果。
    for (const token of [a.token, b.token, c.token]) {
      const own = await matchOf(token)
      expect(own.id).toBe(d.record.id)
      expect(own.status).toBe('settled')
    }
  })

  it('乘客只看得到自己的車資、需求與對話，看不到別人的門口與帳號', async () => {
    await joinAs('A')
    await joinAs('B')
    await joinAs('C')
    const maggie = await joinAs('D')
    const record = maggie.record
    const me = record.riders.find((rider) => rider.username === 'Maggie')!
    const others = record.riders.filter((rider) => rider !== me)
    expect(me.finalFare).toBeGreaterThan(0)
    expect(me.theater.length).toBeGreaterThan(0)
    expect(others).toHaveLength(3)
    for (const peer of others) {
      expect(peer.username).toMatch(/^peer-[A-D]$/)
      expect(peer.finalFare).toBe(0)
      expect(peer.v1.fare).toBe(0)
      expect(peer.theater).toEqual([])
      expect(peer.pitch).toBeNull()
      expect(peer.demand.rawText).toBe('')
      expect(peer.routePage.notes).toBe('')
    }
    // 別人的門口不在資料裡。
    const full = (await (await fetch(`${base}/api/match/judge`)).json()) as MatchRecord
    for (const peer of full.riders.filter((rider) => rider.username !== 'Maggie')) {
      const sent = others.find((rider) => rider.riderId === peer.riderId)!
      expect(sent.routePage.pickup.lat === peer.routePage.pickup.lat && sent.routePage.pickup.lng === peer.routePage.pickup.lng).toBe(false)
    }
  })

  it('評審頁拿到完整資料', async () => {
    await joinAs('A')
    await joinAs('B')
    await joinAs('C')
    await joinAs('D')
    const full = (await (await fetch(`${base}/api/match/judge`)).json()) as MatchRecord
    expect(full.riders.map((rider) => rider.username).sort()).toEqual(['Isa', 'Lin', 'Maggie', 'Yu'])
    expect(full.riders.every((rider) => rider.finalFare > 0)).toBe(true)
  })
})

describe('createApi 取消與改成自己搭', () => {
  it('沒有登入不能取消或改成自己搭', async () => {
    expect((await post('/api/match/leave', {})).status).toBe(401)
    expect((await post('/api/match/solo', {})).status).toBe(401)
  })

  it('還在等時取消：自己不在任何團', async () => {
    const token = await tokenFor('Yu')
    await postAuth('/api/match/join', joinBody('A'), token)
    expect((await postAuth('/api/match/leave', {}, token)).status).toBe(200)
    const own = await fetch(`${base}/api/match`, { headers: { Authorization: `Bearer ${token}` } })
    expect(((await own.json()) as MatchRecord).joins).toEqual([])
  })

  it('改成自己搭：回傳自己的獨乘結果', async () => {
    const token = await tokenFor('Yu')
    await postAuth('/api/match/join', joinBody('A'), token)
    const res = await postAuth('/api/match/solo', {}, token)
    expect(res.status).toBe(200)
    const record = (await res.json()) as MatchRecord
    expect(record.status).toBe('solo')
    expect(record.riders.map((rider) => rider.username)).toEqual(['Yu'])
  })

  it('沒有加入任何團時改成自己搭：404', async () => {
    const token = await tokenFor('Yu')
    expect((await postAuth('/api/match/solo', {}, token)).status).toBe(404)
  })

  it('成團後有人取消：同團的人拿到重算後的結果', async () => {
    const tokens: Record<string, string> = {}
    for (const id of ['A', 'B', 'C', 'D'] as const) {
      tokens[id] = await tokenFor(usernameForRider(id))
      await postAuth('/api/match/join', joinBody(id), tokens[id]!)
    }
    await postAuth('/api/match/leave', {}, tokens.B!)
    const own = await fetch(`${base}/api/match`, { headers: { Authorization: `Bearer ${tokens.A}` } })
    const record = (await own.json()) as MatchRecord
    expect(record.status).toBe('settled')
    expect(record.riders).toHaveLength(3)
  })
})
