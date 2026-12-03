import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authErrorCopy, login, readSessionToken, readSessionUsername, register } from './auth'

function mockSession() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, String(value))
    },
    removeItem: (key: string) => {
      data.delete(key)
    },
  }
}

function respond(status: number, body: unknown) {
  return vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body })
}

beforeEach(() => {
  vi.stubGlobal('sessionStorage', mockSession())
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('login', () => {
  it('成功時寫入伺服器回傳的帳號與 token', async () => {
    vi.stubGlobal('fetch', respond(200, { token: 't1', username: 'Lin', isDemo: true }))
    expect(await login('lin', '')).toEqual({ ok: true, username: 'Lin' })
    expect(readSessionUsername()).toBe('Lin')
    expect(readSessionToken()).toBe('t1')
  })

  it('送出帳號與密碼', async () => {
    const fetch = respond(200, { token: 't', username: 'mia_01' })
    vi.stubGlobal('fetch', fetch)
    await login('mia_01', 'secret123')
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/login')
    expect(JSON.parse(String(init.body))).toEqual({ username: 'mia_01', password: 'secret123' })
  })

  it('帳號或密碼錯誤時不寫 session', async () => {
    vi.stubGlobal('fetch', respond(401, { error: 'bad_login' }))
    expect(await login('mia_01', 'wrong')).toEqual({ ok: false, error: 'bad_login' })
    expect(readSessionUsername()).toBeNull()
  })

  it('連不到伺服器時回 network', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    expect(await login('Yu', '')).toEqual({ ok: false, error: 'network' })
  })
})

describe('register', () => {
  it('成功時直接登入', async () => {
    vi.stubGlobal('fetch', respond(200, { token: 't2', username: 'mia_01', isDemo: false }))
    expect(await register('mia_01', 'secret123')).toEqual({ ok: true, username: 'mia_01' })
    expect(readSessionToken()).toBe('t2')
  })

  it('伺服器的錯誤代碼原樣回傳', async () => {
    for (const error of ['bad_username', 'bad_password', 'username_taken'] as const) {
      vi.stubGlobal('fetch', respond(400, { error }))
      expect(await register('x', 'y')).toEqual({ ok: false, error })
    }
  })

  it('每個錯誤都有英文提示', () => {
    for (const error of ['bad_login', 'bad_username', 'bad_password', 'username_taken', 'network'] as const) {
      expect(authErrorCopy(error)).toMatch(/[A-Za-z]/)
    }
  })
})
