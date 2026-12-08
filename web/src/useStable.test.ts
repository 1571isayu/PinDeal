import { describe, expect, it } from 'vitest'
import { sameOrNext } from './useStable'

describe('sameOrNext：內容沒變就沿用原本的物件', () => {
  it('內容一樣：回傳原本的物件（畫面不會重畫路線）', () => {
    const current = { id: '1', stops: [{ lat: 25, lng: 121 }] }
    const next = { id: '1', stops: [{ lat: 25, lng: 121 }] }
    expect(sameOrNext(current, next)).toBe(current)
  })

  it('內容不一樣：回傳新的物件', () => {
    const current = { id: '1', stops: [{ lat: 25, lng: 121 }] }
    const next = { id: '1', stops: [{ lat: 25.1, lng: 121 }] }
    expect(sameOrNext(current, next)).toBe(next)
  })
})
