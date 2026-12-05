import { describe, expect, it } from 'vitest'
import { pick } from './lang'

describe('pick', () => {
  it('en 選英文，zh 選中文', () => {
    expect(pick('en', 'Log in', '登入')).toBe('Log in')
    expect(pick('zh', 'Log in', '登入')).toBe('登入')
  })
})
