import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppServer } from './index.ts'

let root = ''
let server: Server
let base = ''

// 假的 dist/ 與評審頁，只測 server 怎麼送檔。
beforeEach(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'pindeal-app-'))
  const distDir = path.join(root, 'dist')
  mkdirSync(path.join(distDir, 'assets'), { recursive: true })
  writeFileSync(path.join(distDir, 'index.html'), '<html>rider app</html>')
  writeFileSync(path.join(distDir, 'assets', 'app.js'), 'console.log(1)')
  writeFileSync(path.join(root, 'secret.txt'), 'do not send')
  const theaterHtmlPath = path.join(root, 'theater.html')
  writeFileSync(theaterHtmlPath, '<script type="module" src="/src/judgeMain.ts"></script>')

  server = createAppServer({
    storageDir: path.join(root, 'storage'),
    distDir,
    theaterHtmlPath,
    apiKey: '',
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  rmSync(root, { recursive: true, force: true })
})

describe('createAppServer 靜態檔', () => {
  it('首頁送出 dist/index.html', async () => {
    const res = await fetch(`${base}/`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(await res.text()).toBe('<html>rider app</html>')
  })

  it('assets 依副檔名設定 Content-Type', async () => {
    const res = await fetch(`${base}/assets/app.js`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/javascript')
  })

  it('React Router 的頁面路徑回 index.html', async () => {
    const res = await fetch(`${base}/ride/pay`)
    expect(await res.text()).toBe('<html>rider app</html>')
  })

  it('找不到的檔案回 404，不回 index.html', async () => {
    const res = await fetch(`${base}/assets/missing.js`)
    expect(res.status).toBe(404)
  })

  it('不送出 dist/ 以外的檔案', async () => {
    const res = await fetch(`${base}/..%2Fsecret.txt`)
    expect(await res.text()).not.toContain('do not send')
  })

  it('不是 API 的 POST 回 405', async () => {
    const res = await fetch(`${base}/`, { method: 'POST' })
    expect(res.status).toBe(405)
  })
})

describe('createAppServer 評審頁與 API', () => {
  it('評審頁載入打包後的 judge.js', async () => {
    for (const url of ['/agent-theater', '/agent-theater/']) {
      const html = await (await fetch(`${base}${url}`)).text()
      expect(html).toContain('src="/assets/judge.js"')
      expect(html).not.toContain('/src/judgeMain.ts')
    }
  })

  it('API 與靜態檔在同一個 server', async () => {
    const res = await fetch(`${base}/api/login`, {
      method: 'POST',
      body: JSON.stringify({ username: 'Chiang', password: '' }),
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ username: 'Chiang' })
  })
})
