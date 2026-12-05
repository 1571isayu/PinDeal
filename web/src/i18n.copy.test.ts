import { describe, expect, it } from 'vitest'
import { holdWaitCopy } from './engine/hold'
import { planCopy, payTitle } from './engine/matchView'
import { cancelNotice } from './engine/rideCopy'
import { buildTheater } from './engine/theater'
import { youAreNthRiderCopy, youBoardCopy } from './labels'

// 各處文字的中文版。英文版維持原本的測試。

describe('中文文字', () => {
  it('上車順序', () => {
    expect(youBoardCopy(2, 'zh')).toBe('你是第 2 個上車。')
    expect(youAreNthRiderCopy('Yu', 1, 'zh')).toBe('Yu，你是第 1 位乘客。')
  })

  it('等待倒數：秒數寫成「秒」', () => {
    expect(holdWaitCopy(1, 5, 'zh')).toBe('5 秒後沒人加入，就改成自己搭。')
    expect(holdWaitCopy(2, 90, 'zh')).toBe('1:30後沒有其他人加入，就開始協商。')
  })

  it('方案與標題，含無障礙車', () => {
    expect(payTitle('share', 'zh')).toBe('協商結果')
    expect(planCopy('share', 'accessible', 'zh')).toBe('共乘無障礙計程車方案，上車後一起跳表分帳。')
    expect(planCopy('solo', 'standard', 'zh')).toBe('自己搭計程車')
  })

  it('取消提示', () => {
    expect(cancelNotice(null, 0, 'zh')).toBe('現在取消免費。')
  })
})

describe('代理人對話中文版', () => {
  const base = { username: 'Yu', outcome: 'share' as const, finalWalkMin: 3, finalRideMin: 12, finalFare: 98 }

  it('沒有要求時寫「沒有另外爭取」', () => {
    const lines = buildTheater({ ...base, pitch: null }, 'zh')
    expect(lines).toContain('你沒有額外要求，所以我沒有另外爭取。')
    expect(lines.at(-1)).toBe('你的車資是 NT$98。')
  })

  it('有要求時寫出爭取與讓出的項目', () => {
    const lines = buildTheater({ ...base, pitch: { axis: 'ontime', give: 'fare', note: '' } }, 'zh')
    expect(lines).toContain('我幫你爭取準時抵達，願意讓出車資。')
  })

  it('句數與英文版相同', () => {
    for (const outcome of ['share', 'solo'] as const) {
      const input = { ...base, outcome, pitch: null }
      expect(buildTheater(input, 'zh')).toHaveLength(buildTheater(input, 'en').length)
    }
  })
})
