import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'
import type { ApiHandler } from './server/api.ts'
import { THEATER_HTML_PATH } from './server/theaterPage.ts'

// 開發模式：API 掛在 Vite dev server 上。正式模式用 server/index.ts，同一個 API。
//
// 熱更新：API 用 Vite 的 ssrLoadModule 載入。伺服器端或共用的 .ts 檔（server/、src/）一改，
// 下一個請求就換成新的 API，不用重開 npm run dev。資料都在 SQLite，換 API 不會遺失。

// 會影響 API 的檔案：server/ 與 src/ 底下的 .ts（不含畫面 .tsx 與測試）。
export function affectsApi(file: string): boolean {
  const normalized = file.replaceAll('\\', '/')
  if (!/\/(server|src)\//.test(normalized)) return false
  return normalized.endsWith('.ts') && !normalized.endsWith('.test.ts')
}

export function matchPlugin(apiKey: string): Plugin {
  return {
    name: 'match-api',
    configureServer(server) {
      const storageDir = path.resolve(import.meta.dirname, '../storage')
      let api: Promise<ApiHandler> | null = null

      const loadApi = async (): Promise<ApiHandler> => {
        const mod = (await server.ssrLoadModule('/server/api.ts')) as typeof import('./server/api.ts')
        return mod.createApi({ storageDir, apiKey })
      }

      server.watcher.on('change', (file) => {
        if (!affectsApi(file) || !api) return
        const old = api
        api = null
        void old.then((handler) => handler.close?.()).catch(() => undefined)
        server.config.logger.info(`[match-api] reloaded after ${path.basename(file)} changed`, { timestamp: true })
      })

      server.middlewares.use((req: IncomingMessage, res: ServerResponse, next) => {
        const url = req.url?.split('?')[0] ?? ''
        if (url.startsWith('/api/')) {
          api ??= loadApi()
          void api
            .then((handler) => {
              if (!handler(req, res)) next()
            })
            .catch((error: unknown) => {
              api = null
              server.config.logger.error(`[match-api] ${String(error)}`)
              res.statusCode = 500
              res.end('api_load_failed')
            })
          return
        }
        // 評審頁在 repo 根目錄。不可放進 web/public/。
        if ((url === '/agent-theater' || url === '/agent-theater/') && req.method === 'GET') {
          sendTheater(server, url, res)
          return
        }
        next()
      })
    },
  }
}

function sendTheater(server: ViteDevServer, url: string, res: ServerResponse): void {
  const html = readFileSync(THEATER_HTML_PATH, 'utf8')
  void server
    .transformIndexHtml(url, html)
    .then((out) => sendHtml(res, out))
    .catch(() => sendHtml(res, html))
}

function sendHtml(res: ServerResponse, html: string): void {
  res.statusCode = 200
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(html)
}
