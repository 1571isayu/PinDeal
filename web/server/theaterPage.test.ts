import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  THEATER_BUILT_SCRIPT,
  THEATER_DEV_SCRIPT,
  THEATER_HTML_PATH,
  theaterHtmlForBuild,
} from './theaterPage.ts'

describe('theaterPage', () => {
  it('評審頁原始 HTML 在 repo 根目錄 agent-theater/', () => {
    expect(existsSync(THEATER_HTML_PATH)).toBe(true)
  })

  it('原始 HTML 載入開發用的 TypeScript script', () => {
    expect(readFileSync(THEATER_HTML_PATH, 'utf8')).toContain(`src="${THEATER_DEV_SCRIPT}"`)
  })

  it('正式版把 script 換成打包後的 judge.js', () => {
    const html = theaterHtmlForBuild(readFileSync(THEATER_HTML_PATH, 'utf8'))
    expect(html).toContain(`src="${THEATER_BUILT_SCRIPT}"`)
    expect(html).not.toContain(THEATER_DEV_SCRIPT)
  })

  it('沒有開發 script 的 HTML 保持不變', () => {
    expect(theaterHtmlForBuild('<p>plain</p>')).toBe('<p>plain</p>')
  })
})
