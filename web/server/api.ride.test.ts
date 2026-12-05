import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../src/data.ts'
import { usernameForRider } from '../src/engine/match.ts'
import type { RideView } from '../src/engine/ride.ts'
import { snapshotRoutePage, type MatchJoinBody } from '../src/engine/routePage.ts'
import type { RiderId } from '../src/types.ts'
import { createApi } from './api.ts'

let storageDir = ''
let server: Server
let base = ''

beforeEach(async () => {
  storageDir = mkdtempSync(path.join(tmpdir(), 'pindeal-ride-'))
  const api = createApi({ storageDir, apiKey: '' })
  server = createServer((req, res) => {
    if (!api(req, res)) res.end()
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  rmSync(storageDir, { recursive: true, force: true })
})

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

async function tokenFor(username: string): Promise<string> {
  const res = await fetch(`${base}/api/login`, { method: 'POST', body: JSON.stringify({ username, password: '' }) })
  return ((await res.json()) as { token: string }).token
}

function call(url: string, token: string, method = 'POST', body?: unknown): Promise<Response> {
  return fetch(`${base}${url}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

// 四個 demo 帳號加入，第 4 人加入立刻成交。
async function settleFour(): Promise<Record<string, string>> {
  const tokens: Record<string, string> = {}
  for (const id of ['A', 'B', 'C', 'D'] as const) {
    const name = usernameForRider(id)
    tokens[name] = await tokenFor(name)
    await call('/api/match/join', tokens[name], 'POST', joinBody(id))
  }
  return tokens
}

describe('叫車 API', () => {
  it('沒登入回 401', async () => {
    expect((await fetch(`${base}/api/ride`)).status).toBe(401)
    expect((await fetch(`${base}/api/ride/confirm`, { method: 'POST' })).status).toBe(401)
    expect((await fetch(`${base}/api/ride/board`, { method: 'POST' })).status).toBe(401)
  })

  it('沒有成交的團：GET 回 ride null，confirm 回 404', async () => {
    const token = await tokenFor('Yu')
    expect(await (await call('/api/ride', token, 'GET')).json()).toEqual({ ride: null })
    expect((await call('/api/ride/confirm', token)).status).toBe(404)
  })

  it('成交後 confirm 鎖定一口價；四人都確認後派車', async () => {
    const tokens = await settleFour()
    const first = (await (await call('/api/ride/confirm', tokens.Yu!)).json()) as { ride: RideView }
    expect(first.ride.status).toBe('waiting_others')
    expect(first.ride.lockedFare).toBeGreaterThan(0)
    for (const name of ['Lin', 'Chiang', 'Yang']) await call('/api/ride/confirm', tokens[name]!)
    const view = (await (await call('/api/ride', tokens.Yu!, 'GET')).json()) as { ride: RideView }
    expect(view.ride.status).toBe('dispatched')
    expect(view.ride.taxi?.plate).toBeTruthy()
  })

  it('派車 3 分鐘內取消：leave 回 fee 0', async () => {
    const tokens = await settleFour()
    for (const name of ['Yu', 'Lin', 'Chiang', 'Yang']) await call('/api/ride/confirm', tokens[name]!)
    const res = await call('/api/match/leave', tokens.Yu!)
    expect(await res.json()).toEqual({ ok: true, fee: 0 })
    const view = (await (await call('/api/ride', tokens.Yu!, 'GET')).json()) as { ride: RideView }
    expect(view.ride.status).toBe('cancelled')
  })
})
