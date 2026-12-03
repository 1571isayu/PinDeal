import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Plugin } from 'vite'
import { createApi } from './server/api.ts'
import { THEATER_HTML_PATH } from './server/theaterPage.ts'

// 開發模式：API 掛在 Vite dev server 上。正式模式用 server/index.ts，同一個 API。
export function matchPlugin(apiKey: string): Plugin {
  return {
    name: 'match-api',
    configureServer(server) {
      const api = createApi({
        storageDir: path.resolve(import.meta.dirname, '../storage'),
        apiKey,
      })

      server.middlewares.use((req: IncomingMessage, res: ServerResponse, next) => {
        if (api(req, res)) return
        const url = req.url?.split('?')[0] ?? ''
        // 評審頁在 repo 根目錄。不可放進 web/public/。
        if ((url === '/agent-theater' || url === '/agent-theater/') && req.method === 'GET') {
          const html = readFileSync(THEATER_HTML_PATH, 'utf8')
          void server
            .transformIndexHtml(url, html)
            .then((out) => sendHtml(res, out))
            .catch(() => sendHtml(res, html))
          return
        }
        next()
      })
    },
  }
}

function sendHtml(res: ServerResponse, html: string): void {
  res.statusCode = 200
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(html)
}
