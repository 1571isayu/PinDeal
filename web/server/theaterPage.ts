import path from 'node:path'

// 評審頁的原始 HTML 在 repo 根目錄 agent-theater/。
export const THEATER_HTML_PATH = path.resolve(import.meta.dirname, '../../agent-theater/index.html')

// 開發時評審頁載入 TypeScript 原始碼。正式打包後改載入 vite.config.ts 固定檔名的 judge.js。
export const THEATER_DEV_SCRIPT = '/src/judgeMain.ts'
export const THEATER_BUILT_SCRIPT = '/assets/judge.js'

export function theaterHtmlForBuild(html: string): string {
  return html.replace(`src="${THEATER_DEV_SCRIPT}"`, `src="${THEATER_BUILT_SCRIPT}"`)
}
