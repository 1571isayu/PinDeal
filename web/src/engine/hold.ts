import { pick, type Lang } from '../lang.ts'
// 收人中的團什麼時候出發。
// - real（一般帳號）：從開始收人起最多等 HOLD_MAX_WAIT_MS。後來有人加入也不延長，所以第一個人最多等這麼久。
// - demo（全團都是 demo 帳號）：最後一人加入後閒置 HOLD_IDLE_MS（20 秒），讓 demo 時有時間切換視窗按配對。
// 兩種都一樣：湊滿 4 人立刻出發。
export type HoldMode = 'demo' | 'real'

export const HOLD_IDLE_MS = 20_000
export const HOLD_MAX_WAIT_MS = 3 * 60_000

export type HoldState = {
  joinCount: number
  lastJoinAt: string | null
  openedAt: string | null
  holdMode: HoldMode
}

// 從一團（MatchRecord）取出等待狀態。
export function holdStateOf(record: {
  joins: unknown[]
  lastJoinAt: string | null
  openedAt: string | null
  holdMode: HoldMode
}): HoldState {
  return {
    joinCount: record.joins.length,
    lastJoinAt: record.lastJoinAt,
    openedAt: record.openedAt,
    holdMode: record.holdMode,
  }
}

// 出發的時間（毫秒）。沒有人或時間不明時回 null。
export function holdDeadlineMs(state: HoldState): number | null {
  if (state.joinCount <= 0) return null
  switch (state.holdMode) {
    case 'demo':
      return state.lastJoinAt == null ? null : Date.parse(state.lastJoinAt) + HOLD_IDLE_MS
    case 'real':
      return state.openedAt == null ? null : Date.parse(state.openedAt) + HOLD_MAX_WAIT_MS
    default: {
      const _exhaustive: never = state.holdMode
      return _exhaustive
    }
  }
}

export function holdExpired(state: HoldState, nowMs: number): boolean {
  if (state.joinCount <= 0) return false
  if (state.joinCount >= 4) return true
  const deadline = holdDeadlineMs(state)
  return deadline != null && nowMs >= deadline
}

export function holdRemainingMs(state: HoldState, nowMs: number): number {
  if (state.joinCount <= 0 || state.joinCount >= 4) return 0
  const deadline = holdDeadlineMs(state)
  return deadline == null ? 0 : Math.max(0, deadline - nowMs)
}

// 60 秒以上用 m:ss，以下用秒數。
export function formatWait(remainingSec: number): string {
  if (remainingSec < 60) return `${remainingSec}s`
  const minutes = Math.floor(remainingSec / 60)
  const seconds = String(remainingSec % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}

export function holdWaitCopy(joinCount: number, remainingSec: number, lang: Lang = 'en'): string {
  const raw = formatWait(remainingSec)
  const wait = lang === 'zh' && raw.endsWith('s') ? `${raw.slice(0, -1)} 秒` : raw
  if (joinCount <= 1) return pick(lang, `Solo taxi in ${wait} if no one joins.`, `${wait}後沒人加入，就改成自己搭。`)
  return pick(lang, `Match starts in ${wait} if no one else joins.`, `${wait}後沒有其他人加入，就開始協商。`)
}

export function holdWaitLine(state: HoldState, nowMs: number, lang: Lang = 'en'): string {
  return holdWaitCopy(state.joinCount, Math.ceil(holdRemainingMs(state, nowMs) / 1000), lang)
}

// 全團都是 demo 帳號才用 demo 的等法。混了一般帳號就用真實的等法。
export function holdModeFor(usernames: string[], isDemo: (username: string) => boolean): HoldMode {
  return usernames.length > 0 && usernames.every(isDemo) ? 'demo' : 'real'
}
