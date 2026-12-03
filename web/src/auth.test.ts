import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SESSION_TOKEN_KEY,
  SESSION_USERNAME_KEY,
  authHeaders,
  clearSessionUsername,
  readSessionRiderId,
  readSessionToken,
  readSessionUsername,
  writeSession,
} from './auth'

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

describe('session 淺層', () => {
  const localStorage = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() }

  beforeEach(() => {
    vi.stubGlobal('sessionStorage', mockSession())
    vi.stubGlobal('localStorage', localStorage)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('沒有登入時讀不到帳號與 token', () => {
    expect(readSessionUsername()).toBeNull()
    expect(readSessionToken()).toBe('')
    expect(authHeaders()).toEqual({})
  })

  it('寫入後讀到帳號與 token', () => {
    writeSession('mia_01', 'tok')
    expect(readSessionUsername()).toBe('mia_01')
    expect(readSessionToken()).toBe('tok')
    expect(sessionStorage.getItem(SESSION_USERNAME_KEY)).toBe('mia_01')
    expect(sessionStorage.getItem(SESSION_TOKEN_KEY)).toBe('tok')
  })

  it('不寫 localStorage：每個分頁各自登入', () => {
    writeSession('Yu', 'tok')
    expect(localStorage.setItem).not.toHaveBeenCalled()
  })

  it('有帳號但沒有 token 時當成沒登入', () => {
    sessionStorage.setItem(SESSION_USERNAME_KEY, 'Yu')
    expect(readSessionUsername()).toBeNull()
  })

  it('清除後讀不到', () => {
    writeSession('Yu', 'tok')
    clearSessionUsername()
    expect(readSessionUsername()).toBeNull()
    expect(readSessionToken()).toBe('')
  })

  it('另一個 sessionStorage 讀不到上一筆', () => {
    writeSession('Yu', 'tok')
    vi.stubGlobal('sessionStorage', mockSession())
    expect(readSessionUsername()).toBeNull()
  })
})

describe('session 帳號類型', () => {
  beforeEach(() => {
    vi.stubGlobal('sessionStorage', mockSession())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('demo 帳號對到人設 Yu A、Lin B、Chiang C、Yang D，大小寫不分', () => {
    const cases = [
      ['yu', 'A'],
      ['LIN', 'B'],
      ['Chiang', 'C'],
      ['yang', 'D'],
    ] as const
    for (const [name, preset] of cases) {
      writeSession(name, 'tok')
      expect(readSessionRiderId()).toBe(preset)
    }
  })

  it('一般帳號沒有人設', () => {
    writeSession('mia_01', 'tok')
    expect(readSessionRiderId()).toBeNull()
  })

  it('登入後每個請求帶 Bearer token', () => {
    writeSession('mia_01', 'abc')
    expect(authHeaders()).toEqual({ Authorization: 'Bearer abc' })
  })
})
