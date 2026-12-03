import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type Server, type ServerResponse } from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApi, sendJson } from './api.ts'
import { THEATER_HTML_PATH, theaterHtmlForBuild } from './theaterPage.ts'

export type AppServerOptions = {
  storageDir: string
  // npm run build 的輸出（web/dist）。
  distDir: string
  theaterHtmlPath: string
  apiKey: string
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

// 正式模式：一個 Node server 同時提供 API、打包後的乘客 App、評審頁。不需要 Vite。
export function createAppServer(options: AppServerOptions): Server {
  const api = createApi({ storageDir: options.storageDir, apiKey: options.apiKey })
  const distDir = path.resolve(options.distDir)

  return createServer((req, res) => {
    if (api(req, res)) return
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const url = decodeURIComponent(req.url?.split('?')[0] ?? '/')

    if (url === '/agent-theater' || url === '/agent-theater/') {
      const html = theaterHtmlForBuild(readFileSync(options.theaterHtmlPath, 'utf8'))
      sendFile(res, html, '.html')
      return
    }

    // 只送出 dist/ 內的檔案。路徑跑出 dist/ 時不送。
    const filePath = path.resolve(distDir, `.${url}`)
    const insideDist = filePath === distDir || filePath.startsWith(distDir + path.sep)
    if (insideDist && existsSync(filePath) && statSync(filePath).isFile()) {
      sendFile(res, readFileSync(filePath), path.extname(filePath))
      return
    }

    // 有副檔名但找不到：回 404。沒有副檔名：React Router 的頁面，回 index.html。
    if (path.extname(url)) {
      res.statusCode = 404
      res.end('Not found')
      return
    }
    sendFile(res, readFileSync(path.join(distDir, 'index.html')), '.html')
  })
}

function sendFile(res: ServerResponse, body: string | Buffer, ext: string): void {
  res.statusCode = 200
  res.setHeader('Content-Type', CONTENT_TYPES[ext] ?? 'application/octet-stream')
  res.end(body)
}

// 直接執行此檔時啟動 server：npm start。
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const webDir = path.resolve(import.meta.dirname, '..')
  const port = Number(process.env.PORT ?? 3000)
  const server = createAppServer({
    storageDir: path.resolve(webDir, '../storage'),
    distDir: path.join(webDir, 'dist'),
    theaterHtmlPath: THEATER_HTML_PATH,
    apiKey: process.env.OPENROUTER_API_KEY ?? '',
  })
  server.listen(port, () => {
    console.log(`PinDeal server: http://localhost:${port}`)
    console.log(`Agent theater: http://localhost:${port}/agent-theater/`)
  })
}
