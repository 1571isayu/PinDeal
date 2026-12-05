import { pick, type Lang } from './lang'
import { demoPresetFor, normalizeUsername } from './engine/match'
import type { LastSetup, RiderId, Username } from './types'

// 每個分頁各自登入（demo 需要 4 個分頁登入 4 個人），所以存在 sessionStorage，不用 localStorage 或 cookie。
export const SESSION_USERNAME_KEY = 'pindeal.username'
export const SESSION_TOKEN_KEY = 'pindeal.token'

function sessionStore(): Storage | null {
  try {
    return globalThis.sessionStorage
  } catch {
    return null
  }
}

export function readSessionUsername(): Username | null {
  const raw = sessionStore()?.getItem(SESSION_USERNAME_KEY)
  if (!raw || !readSessionToken()) return null
  return normalizeUsername(raw)
}

export function readSessionToken(): string {
  return sessionStore()?.getItem(SESSION_TOKEN_KEY) ?? ''
}

export function writeSession(username: Username, token: string): void {
  sessionStore()?.setItem(SESSION_USERNAME_KEY, username)
  sessionStore()?.setItem(SESSION_TOKEN_KEY, token)
}

export function clearSessionUsername(): void {
  sessionStore()?.removeItem(SESSION_USERNAME_KEY)
  sessionStore()?.removeItem(SESSION_TOKEN_KEY)
}

// demo 帳號回傳人設代號；一般帳號回傳 null。
export function readSessionRiderId(): RiderId | null {
  const username = readSessionUsername()
  return username ? demoPresetFor(username) : null
}

export function authHeaders(): Record<string, string> {
  const token = readSessionToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export type AuthError = 'bad_login' | 'bad_username' | 'bad_password' | 'username_taken' | 'network'

export type AuthResult = { ok: true; username: Username } | { ok: false; error: AuthError }

export function authErrorCopy(error: AuthError, lang: Lang = 'en'): string {
  switch (error) {
    case 'bad_login':
      return pick(lang, 'Wrong username or password.', '帳號或密碼錯誤。')
    case 'bad_username':
      return pick(lang, 'Username must be 3–20 letters, numbers, or underscores.', '帳號要 3–20 個英文字母、數字或底線。')
    case 'bad_password':
      return pick(lang, 'Password must be at least 8 characters.', '密碼至少要 8 個字元。')
    case 'username_taken':
      return pick(lang, 'This username is taken.', '這個帳號已經有人用了。')
    case 'network':
      return pick(lang, 'Could not reach the server. Try again.', '連不到伺服器，請再試一次。')
    default: {
      const _exhaustive: never = error
      return _exhaustive
    }
  }
}

const AUTH_ERRORS: AuthError[] = ['bad_login', 'bad_username', 'bad_password', 'username_taken']

async function postAuth(url: string, username: string, password: string): Promise<AuthResult> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
    const body = (await response.json()) as { token?: unknown; username?: unknown; error?: unknown }
    if (!response.ok || typeof body.token !== 'string' || typeof body.username !== 'string') {
      const error = AUTH_ERRORS.find((code) => code === body.error) ?? 'bad_login'
      return { ok: false, error }
    }
    writeSession(body.username, body.token)
    return { ok: true, username: body.username }
  } catch {
    return { ok: false, error: 'network' }
  }
}

// demo 帳號（Yu、Chiang、Lin、Yang）密碼留空。
export function login(username: string, password: string): Promise<AuthResult> {
  return postAuth('/api/login', username, password)
}

export function register(username: string, password: string): Promise<AuthResult> {
  return postAuth('/api/register', username, password)
}

export type MeResult =
  | { kind: 'ok'; username: Username; isDemo: boolean; lastSetup: LastSetup | null }
  // token 無效或過期：要重新登入。
  | { kind: 'logged_out' }
  // 連不到伺服器：保留本機的登入。
  | { kind: 'offline' }

export async function fetchMe(): Promise<MeResult> {
  try {
    const response = await fetch('/api/me', { headers: authHeaders() })
    if (response.status === 401) return { kind: 'logged_out' }
    if (!response.ok) return { kind: 'offline' }
    const body = (await response.json()) as { username?: unknown; isDemo?: unknown; lastSetup?: unknown }
    if (typeof body.username !== 'string') return { kind: 'offline' }
    return {
      kind: 'ok',
      username: body.username,
      isDemo: body.isDemo === true,
      lastSetup: (body.lastSetup as LastSetup | null | undefined) ?? null,
    }
  } catch {
    return { kind: 'offline' }
  }
}

export async function logoutOnServer(): Promise<void> {
  try {
    await fetch('/api/logout', { method: 'POST', headers: authHeaders() })
  } catch {
    // 離線時只清本機。token 7 天後過期。
  }
}
