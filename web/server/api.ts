import { mkdirSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { snapshotRoutePage, type MatchJoinBody } from '../src/engine/routePage.ts'
import { advanceRides, boardRide, cancelRide, confirmRide, openRides, resetRides, rideViewFor } from './rideStore.ts'
import {
  emptyMatch,
  flushHold,
  joinMatch,
  leaveMatch,
  openMatchStore,
  readMatchFor,
  resetMatch,
  rideSolo,
} from './matchStore.ts'
import { riderView } from './riderView.ts'
import {
  createSession,
  deleteSession,
  loadLastSetup,
  openUsersDb,
  registerUser,
  saveLastSetup,
  seedUsers,
  userForToken,
  verifyLogin,
  type UserRecord,
} from './users.ts'

export type ApiOptions = {
  // storage/ 在 repo 根目錄。不可放在 Vite public/。public/ 會被靜態送出。
  storageDir: string
  apiKey: string
}

// 回傳 true：此請求是 API，已回應。回傳 false：不是 API，交給下一個處理者。
export type ApiHandler = ((req: IncomingMessage, res: ServerResponse) => boolean) & { close?: () => void }

// 開發（Vite plugin）與正式（server/index.ts）共用同一個 API。
export function createApi(options: ApiOptions): ApiHandler {
  mkdirSync(options.storageDir, { recursive: true })
  // 帳號與配對在同一個 SQLite 檔。舊版的 storage/matches/current.json 不再使用。
  const db = openUsersDb(path.join(options.storageDir, 'users.sqlite'))
  seedUsers(db)
  const matches = openMatchStore(db)
  openRides(matches)
  const { apiKey } = options

  const handler: ApiHandler = (req, res) => {
    const url = req.url?.split('?')[0] ?? ''

    if (url === '/api/register' && req.method === 'POST') {
      void (async () => {
        const body = await readJson(req)
        const result = registerUser(db, text(body.username), text(body.password))
        if (!result.ok) {
          sendJson(res, result.error === 'username_taken' ? 409 : 400, { error: result.error })
          return
        }
        sendJson(res, 200, sessionBody(result.user, createSession(db, result.user.id)))
      })()
      return true
    }

    if (url === '/api/login' && req.method === 'POST') {
      void (async () => {
        const body = await readJson(req)
        const user = verifyLogin(db, text(body.username), text(body.password))
        if (!user) {
          sendJson(res, 401, { error: 'bad_login' })
          return
        }
        sendJson(res, 200, sessionBody(user, createSession(db, user.id)))
      })()
      return true
    }

    if (url === '/api/logout' && req.method === 'POST') {
      deleteSession(db, bearerToken(req))
      sendJson(res, 200, { ok: true })
      return true
    }

    if (url === '/api/me' && req.method === 'GET') {
      const user = userForToken(db, bearerToken(req))
      if (!user) {
        sendJson(res, 401, { error: 'not_logged_in' })
        return true
      }
      // demo 帳號每次都帶入 data.ts 的人設，不記住上次的設定。
      const lastSetup = user.isDemo ? null : loadLastSetup(db, user.id)
      sendJson(res, 200, { username: user.username, isDemo: user.isDemo, lastSetup })
      return true
    }

    // 乘客：自己所在的團。其他人的私人資料已拿掉（riderView）。
    if (url === '/api/match' && req.method === 'GET') {
      const user = userForToken(db, bearerToken(req))
      if (!user) {
        sendJson(res, 401, { error: 'not_logged_in' })
        return true
      }
      void flushHold(matches, { apiKey })
        .then(() => {
          advanceRides(matches)
          const record = readMatchFor(matches, user.username)
          sendJson(res, 200, record ? riderView(record, user.username) : emptyMatch())
        })
        .catch(() => sendJson(res, 500, { error: 'match_settle_failed' }))
      return true
    }

    // 評審頁：最新一團的完整資料（評審頁只顯示 Agent 代號，不顯示帳號名稱）。
    if (url === '/api/match/judge' && req.method === 'GET') {
      void flushHold(matches, { apiKey })
        .then((record) => sendJson(res, 200, record))
        .catch(() => sendJson(res, 500, { error: 'match_settle_failed' }))
      return true
    }

    // 乘客取消：
    // - 已按 Call taxi now：取消叫車，照規則收取消費（派車 3 分鐘內免費），已上車不能取消
    // - 還在等就離開；已成團還沒確認就拿掉自己，剩下的人重算（免費）
    if (url === '/api/match/leave' && req.method === 'POST') {
      const user = userForToken(db, bearerToken(req))
      if (!user) {
        sendJson(res, 401, { error: 'not_logged_in' })
        return true
      }
      const cancelled = cancelRide(matches, user.username)
      if (cancelled === 'on_board') {
        sendJson(res, 409, { error: 'on_board' })
        return true
      }
      if (cancelled) {
        sendJson(res, 200, { ok: true, fee: cancelled.fee })
        return true
      }
      void leaveMatch(matches, user.username, { apiKey })
        .then(() => sendJson(res, 200, { ok: true, fee: 0 }))
        .catch(() => sendJson(res, 500, { error: 'leave_failed' }))
      return true
    }

    // 叫車狀態（只有自己的）：一口價、派車、車輛與駕駛、上車與下車時間、扣款。
    if (url === '/api/ride' && req.method === 'GET') {
      const user = userForToken(db, bearerToken(req))
      if (!user) {
        sendJson(res, 401, { error: 'not_logged_in' })
        return true
      }
      sendJson(res, 200, { ride: rideViewFor(matches, user.username) })
      return true
    }

    // 按 Call taxi now：鎖定一口價並授權付款；同一台車的人都確認了就派車。
    if (url === '/api/ride/confirm' && req.method === 'POST') {
      const user = userForToken(db, bearerToken(req))
      if (!user) {
        sendJson(res, 401, { error: 'not_logged_in' })
        return true
      }
      const ride = confirmRide(matches, user.username)
      sendJson(res, ride ? 200 : 404, ride ? { ride } : { error: 'no_match' })
      return true
    }

    // 車到了，按 I'm in the taxi。
    if (url === '/api/ride/board' && req.method === 'POST') {
      const user = userForToken(db, bearerToken(req))
      if (!user) {
        sendJson(res, 401, { error: 'not_logged_in' })
        return true
      }
      sendJson(res, 200, { ride: boardRide(matches, user.username) })
      return true
    }

    // 不等了，改成自己搭。回傳此人的獨乘結果。
    if (url === '/api/match/solo' && req.method === 'POST') {
      const user = userForToken(db, bearerToken(req))
      if (!user) {
        sendJson(res, 401, { error: 'not_logged_in' })
        return true
      }
      void rideSolo(matches, user.username, { apiKey })
        .then((record) => {
          if (!record) {
            sendJson(res, 404, { error: 'no_match' })
            return
          }
          sendJson(res, 200, riderView(record, user.username))
        })
        .catch(() => sendJson(res, 500, { error: 'solo_failed' }))
      return true
    }

    // demo 用：清掉全部的團。只有登入的 demo 帳號可以用。
    if (url === '/api/match/reset' && req.method === 'POST') {
      const user = userForToken(db, bearerToken(req))
      if (!user?.isDemo) {
        sendJson(res, 403, { error: 'demo_only' })
        return true
      }
      resetMatch(matches)
      resetRides(matches)
      sendJson(res, 200, { ok: true })
      return true
    }

    if (url === '/api/match/join' && req.method === 'POST') {
      // 加入配對必須登入。帳號名稱來自登入 token，不信任 body 裡的 username。
      const user = userForToken(db, bearerToken(req))
      if (!user) {
        sendJson(res, 401, { error: 'not_logged_in' })
        return true
      }
      void (async () => {
        try {
          const payload = JSON.parse((await readBody(req)) || '{}') as MatchJoinBody
          // 步行圈與共乘上限由伺服器重算，不信任前端送來的值（例如要輪椅位的人步行一律 0）。
          const body = { ...payload, username: user.username, routePage: snapshotRoutePage(payload.routePage) }
          const record = await joinMatch(matches, body, { apiKey })
          // 加入成功才記住這次的設定。demo 帳號不記。
          if (!user.isDemo) {
            saveLastSetup(db, user.id, {
              demand: body.demand,
              pickup: body.routePage.pickup,
              dropoff: body.routePage.dropoff,
            })
          }
          sendJson(res, 200, riderView(record, user.username))
        } catch {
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
  // dev server 熱更新時換新的 API，舊的資料庫連線要關掉。
  handler.close = () => db.close()
  return handler
}

function sessionBody(user: UserRecord, token: string) {
  return { token, username: user.username, isDemo: user.isDemo }
}

// 登入 token 放在 Authorization: Bearer <token>。不用 cookie：同一個瀏覽器的每個分頁可以登入不同帳號（demo 需要）。
export function bearerToken(req: IncomingMessage): string {
  const header = req.headers.authorization ?? ''
  return header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : ''
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  try {
    const value = JSON.parse((await readBody(req)) || '{}') as unknown
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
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
