import { mkdirSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { MatchJoinBody } from '../src/engine/routePage.ts'
import { flushHold, isJoinMatchError, joinMatch, resetMatch } from './matchStore.ts'
import { findUserByUsername, openUsersDb, seedUsers } from './users.ts'

export type ApiOptions = {
  // storage/ 在 repo 根目錄。不可放在 Vite public/。public/ 會被靜態送出。
  storageDir: string
  apiKey: string
}

// 回傳 true：此請求是 API，已回應。回傳 false：不是 API，交給下一個處理者。
export type ApiHandler = (req: IncomingMessage, res: ServerResponse) => boolean

// 開發（Vite plugin）與正式（server/index.ts）共用同一個 API。
export function createApi(options: ApiOptions): ApiHandler {
  mkdirSync(options.storageDir, { recursive: true })
  const matchFile = path.join(options.storageDir, 'matches', 'current.json')
  mkdirSync(path.dirname(matchFile), { recursive: true })
  const db = openUsersDb(path.join(options.storageDir, 'users.sqlite'))
  seedUsers(db)
  const { apiKey } = options

  return (req, res) => {
    const url = req.url?.split('?')[0] ?? ''

    if (url === '/api/login' && req.method === 'POST') {
      void (async () => {
        let username = ''
        try {
          const payload = JSON.parse((await readBody(req)) || '{}') as { username?: unknown }
          username = typeof payload.username === 'string' ? payload.username : ''
        } catch {
          username = ''
        }
        const user = findUserByUsername(db, username)
        if (!user) {
          sendJson(res, 404, { error: 'unknown_user' })
          return
        }
        sendJson(res, 200, { id: user.id, username: user.username, riderId: user.riderId })
      })()
      return true
    }

    if (url === '/api/match' && req.method === 'GET') {
      void flushHold(matchFile, { apiKey })
        .then((record) => sendJson(res, 200, record))
        .catch(() => sendJson(res, 500, { error: 'match_settle_failed' }))
      return true
    }

    if (url === '/api/match/reset' && req.method === 'POST') {
      resetMatch(matchFile)
      sendJson(res, 200, { ok: true })
      return true
    }

    if (url === '/api/match/join' && req.method === 'POST') {
      void (async () => {
        try {
          const payload = JSON.parse((await readBody(req)) || '{}') as MatchJoinBody
          sendJson(res, 200, await joinMatch(matchFile, payload, { apiKey }))
        } catch (error) {
          if (isJoinMatchError(error)) {
            sendJson(res, 409, { error: error.error })
            return
          }
          sendJson(res, 400, { error: 'bad_request' })
        }
      })()
      return true
    }

    // 未知的 /api 路徑回 404，不交給前端頁面。
    if (url.startsWith('/api/')) {
      sendJson(res, 404, { error: 'not_found' })
      return true
    }
    return false
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}
