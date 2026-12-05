import { describe, expect, it } from 'vitest'
import { pick } from './lang'

describe('pick', () => {
  it('en 選英文，zh 選中文', () => {
    expect(pick('en', 'Log in', '登入')).toBe('Log in')
    expect(pick('zh', 'Log in', '登入')).toBe('登入')
  })
})

describe('readLang / saveLang', () => {
  it('沒選過時預設中文', async () => {
    const { DEFAULT_LANG, readLang } = await import('./lang')
    expect(DEFAULT_LANG).toBe('zh')
    expect(readLang()).toBe('zh')
  })

  it('地圖服務的語言代碼', async () => {
    const { mapLanguageOf } = await import('./lang')
    expect(mapLanguageOf('zh')).toBe('zh-TW')
    expect(mapLanguageOf('en')).toBe('en')
  })
})
