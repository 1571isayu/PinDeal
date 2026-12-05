import { describe, expect, it } from 'vitest'
import { cloneHsinchuRider } from '../data'
import { runMatch, usernameForRider, type MatchSeed } from './match'
import { snapshotRoutePage } from './routePage'
import { judgeThread, type JudgeBlock } from './judgeTheater'

function seedFrom(id: 'A' | 'B' | 'C' | 'D'): MatchSeed {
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

function textOf(blocks: JudgeBlock[]): string {
  return blocks
    .map((block) => ('text' in block ? block.text : [('title' in block ? block.title : block.label), ...block.lines].join('\n')))
    .join('\n')
}

const DAY = Date.parse('2026-12-05T06:00:00.000Z')

describe('評審頁中文版', () => {
  const record = runMatch([seedFrom('A'), seedFrom('B'), seedFrom('C'), seedFrom('D')], DAY)
  const zh = judgeThread(record, DAY, 'zh')
  const en = judgeThread(record, DAY, 'en')

  it('區塊數量與英文版相同', () => {
    expect(zh.map((block) => block.kind)).toEqual(en.map((block) => block.kind))
  })

  it('仲裁者與代理人寫成中文', () => {
    const text = textOf(zh)
    expect(text).toContain('仲裁者 · v1')
    expect(text).toContain('代理人 A')
    expect(text).toContain('一台車跑一趟')
    expect(text).not.toContain('Arbiter mind')
    expect(text).not.toContain('Agent A')
  })

  it('預設仍是英文（舊的呼叫方式不變）', () => {
    expect(textOf(judgeThread(record, DAY))).toContain('Arbiter mind · v1')
  })
})
