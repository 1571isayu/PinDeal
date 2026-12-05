import { authHeaders } from '../auth'
import { pick, type Lang } from '../lang'
import type { MatchRecord } from './match'
import type { MatchJoinBody } from './routePage'

export type JoinErrorCode = 'not_logged_in'

export type JoinMatchResult =
  | { ok: true; record: MatchRecord }
  | { ok: false; message: string }

export const MATCH_POLL_MS = 800

export function joinErrorCopy(code: JoinErrorCode, lang: Lang = 'en'): string {
  switch (code) {
    case 'not_logged_in':
      return pick(lang, 'Your login expired. Log out and log in again.', '登入已過期，請登出再重新登入。')
    default: {
      const _exhaustive: never = code
      return _exhaustive
    }
  }
}

export function joinErrorMessage(error: unknown, lang: Lang = 'en'): string {
  if (error === 'not_logged_in') {
    return joinErrorCopy(error, lang)
  }
  return pick(lang, 'Could not join this group.', '無法加入這一團。')
}

export async function postMatchJoin(body: MatchJoinBody, lang: Lang = 'en'): Promise<JoinMatchResult> {
  try {
    const response = await fetch('/api/match/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(body),
    })
    if (response.ok) {
      const record = (await response.json()) as MatchRecord
      return { ok: true, record }
    }
    let error: unknown = ''
    try {
      const payload = (await response.json()) as { error?: unknown }
      error = payload.error
    } catch {
      error = ''
    }
    return { ok: false, message: joinErrorMessage(error, lang) }
  } catch {
    return { ok: false, message: joinErrorMessage('', lang) }
  }
}

// 乘客：自己所在的團（其他人的私人資料已由伺服器拿掉）。
export async function fetchMatch(): Promise<MatchRecord> {
  const response = await fetch('/api/match', { headers: authHeaders() })
  if (!response.ok) {
    throw new Error('match_unavailable')
  }
  return (await response.json()) as MatchRecord
}

// 取消：還在等就離開；已成團就拿掉自己，剩下的人由伺服器重算。
// 已叫車時照規則收取消費。回傳取消費；失敗（例如已上車）時回 null。
export async function leaveMatch(): Promise<{ fee: number } | null> {
  try {
    const response = await fetch('/api/match/leave', { method: 'POST', headers: authHeaders() })
    if (!response.ok) return null
    const body = (await response.json()) as { fee?: number }
    return { fee: body.fee ?? 0 }
  } catch {
    return null
  }
}

// 不等了，改成自己搭。成功時回傳自己的獨乘結果。
export async function rideSoloNow(): Promise<MatchRecord | null> {
  try {
    const response = await fetch('/api/match/solo', { method: 'POST', headers: authHeaders() })
    if (!response.ok) return null
    return (await response.json()) as MatchRecord
  } catch {
    return null
  }
}

// 評審頁：最新一團的完整資料。
export async function fetchJudgeMatch(): Promise<MatchRecord> {
  const response = await fetch('/api/match/judge')
  if (!response.ok) {
    throw new Error('match_unavailable')
  }
  return (await response.json()) as MatchRecord
}
