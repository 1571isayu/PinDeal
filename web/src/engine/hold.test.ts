import { describe, expect, it } from 'vitest'
import {
  HOLD_IDLE_MS,
  HOLD_MAX_WAIT_MS,
  formatWait,
  holdExpired,
  holdModeFor,
  holdRemainingMs,
  holdStateOf,
  holdWaitCopy,
  holdWaitLine,
  type HoldState,
} from './hold'

const T0 = Date.parse('2026-12-04T00:00:00.000Z')
const AT = '2026-12-04T00:00:00.000Z'
const iso = (ms: number) => new Date(ms).toISOString()

function demo(joinCount: number, lastJoinAt: string | null = AT): HoldState {
  return { joinCount, lastJoinAt, openedAt: AT, holdMode: 'demo' }
}

function real(joinCount: number, openedAt: string | null = AT, lastJoinAt: string | null = AT): HoldState {
  return { joinCount, lastJoinAt, openedAt, holdMode: 'real' }
}

describe('等待時間常數', () => {
  it('demo 閒置 20 秒（demo 時有時間切換視窗）；一般帳號最多等 3 分鐘', () => {
    expect(HOLD_IDLE_MS).toBe(20_000)
    expect(HOLD_MAX_WAIT_MS).toBe(180_000)
  })
})

describe('holdModeFor', () => {
  const isDemo = (name: string) => ['Yu', 'Lin'].includes(name)

  it('全是 demo 帳號用 demo', () => {
    expect(holdModeFor(['Yu', 'Lin'], isDemo)).toBe('demo')
  })

  it('混了一般帳號用 real', () => {
    expect(holdModeFor(['Yu', 'mia_01'], isDemo)).toBe('real')
  })

  it('沒有人時用 real', () => {
    expect(holdModeFor([], isDemo)).toBe('real')
  })
})

describe('holdExpired 共同規則', () => {
  it('沒有人不到期', () => {
    expect(holdExpired(demo(0), T0 + 600_000)).toBe(false)
    expect(holdExpired(real(0), T0 + 600_000)).toBe(false)
  })

  it('湊滿 4 人立刻出發', () => {
    expect(holdExpired(demo(4, null), T0)).toBe(true)
    expect(holdExpired(real(4, null, null), T0)).toBe(true)
  })
})

describe('holdExpired demo：最後一人加入後閒置 20 秒', () => {
  it('差 1ms 不到期，剛好到就到期', () => {
    expect(holdExpired(demo(1), T0 + HOLD_IDLE_MS - 1)).toBe(false)
    expect(holdExpired(demo(1), T0 + HOLD_IDLE_MS)).toBe(true)
  })

  it('2、3 人一樣', () => {
    expect(holdExpired(demo(2), T0 + HOLD_IDLE_MS)).toBe(true)
    expect(holdExpired(demo(3), T0 + HOLD_IDLE_MS)).toBe(true)
  })

  it('有人新加入（lastJoinAt 變晚）就重新計時', () => {
    expect(holdExpired(demo(2, iso(T0 + 4_000)), T0 + HOLD_IDLE_MS)).toBe(false)
  })

  it('lastJoinAt 不明時不到期', () => {
    expect(holdExpired(demo(1, null), T0 + 10 * HOLD_IDLE_MS)).toBe(false)
  })
})

describe('holdExpired real：從開始收人起最多 3 分鐘', () => {
  it('2:59.999 不到期，3:00 到期', () => {
    expect(holdExpired(real(1), T0 + 179_999)).toBe(false)
    expect(holdExpired(real(1), T0 + 180_000)).toBe(true)
  })

  it('後來有人加入也不延長：第一個人最多等 3 分鐘', () => {
    const late = real(3, AT, iso(T0 + 170_000))
    expect(holdExpired(late, T0 + 180_000)).toBe(true)
  })

  it('openedAt 不明時不到期', () => {
    expect(holdExpired(real(2, null), T0 + 600_000)).toBe(false)
  })
})

describe('holdRemainingMs', () => {
  it('demo 剩下的毫秒數', () => {
    expect(holdRemainingMs(demo(1), T0 + HOLD_IDLE_MS - 1)).toBe(1)
  })

  it('real 剩下的毫秒數', () => {
    expect(holdRemainingMs(real(2), T0 + 60_000)).toBe(120_000)
  })

  it('沒有人、滿 4 人、已過時間都是 0', () => {
    expect(holdRemainingMs(real(0), T0)).toBe(0)
    expect(holdRemainingMs(real(4), T0)).toBe(0)
    expect(holdRemainingMs(real(1), T0 + 999_999)).toBe(0)
  })
})

describe('holdStateOf', () => {
  it('從一團取出等待狀態', () => {
    const record = { joins: [1, 2], lastJoinAt: AT, openedAt: AT, holdMode: 'real' as const }
    expect(holdStateOf(record)).toEqual(real(2))
  })
})

describe('倒數文案', () => {
  it('60 秒以下寫秒數，60 秒以上寫 m:ss', () => {
    expect(formatWait(0)).toBe('0s')
    expect(formatWait(59)).toBe('59s')
    expect(formatWait(60)).toBe('1:00')
    expect(formatWait(161)).toBe('2:41')
    expect(formatWait(180)).toBe('3:00')
  })

  it('1 人寫獨乘句，2 人以上寫配對句', () => {
    expect(holdWaitCopy(1, 4)).toBe('Solo taxi in 4s if no one joins.')
    expect(holdWaitCopy(2, 161)).toBe('Match starts in 2:41 if no one else joins.')
  })

  it('剩餘時間無條件進位到秒', () => {
    expect(holdWaitLine(demo(1), T0 + 1)).toBe('Solo taxi in 20s if no one joins.')
    expect(holdWaitLine(real(2), T0 + 1)).toBe('Match starts in 3:00 if no one else joins.')
  })
})
