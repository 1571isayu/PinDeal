import Database from 'better-sqlite3'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { isDemoUsername, normalizeUsername, USERNAMES } from '../src/engine/match.ts'
import type { LastSetup, Username } from '../src/types.ts'

export type UserRecord = {
  id: number
  username: Username
  // demo 帳號不需密碼，設定頁帶入 data.ts 的人設。
  isDemo: boolean
}

export type UsersDb = InstanceType<typeof Database>

export type RegisterError = 'bad_username' | 'bad_password' | 'username_taken'

// 帳號：3–20 個英文字母、數字或底線。密碼：至少 8 個字元。
export const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/
export const PASSWORD_MIN = 8

// 登入 token 有效 7 天。
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

export function openUsersDb(dbPath: string): UsersDb {
  const db = new Database(dbPath)
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE
    )
  `)
  // 舊的資料庫只有 id 與 username。缺少的欄位在這裡補上。
  const columns = (db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name)
  if (!columns.includes('password_hash')) db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT')
  if (!columns.includes('created_at')) db.exec('ALTER TABLE users ADD COLUMN created_at TEXT')
  db.exec(`
    CREATE TABLE IF NOT EXISTS last_setups (
      user_id INTEGER PRIMARY KEY REFERENCES users(id),
      setup_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      expires_at INTEGER NOT NULL
    )
  `)
  return db
}

export function seedUsers(db: UsersDb): void {
  const insert = db.prepare('INSERT OR IGNORE INTO users (username) VALUES (?)')
  const seed = db.transaction(() => {
    for (const username of USERNAMES) {
      insert.run(username)
    }
  })
  seed()
}

type UserRow = { id: number; username: string; password_hash: string | null }

function toUser(row: UserRow): UserRecord {
  return { id: row.id, username: row.username, isDemo: isDemoUsername(row.username) }
}

function findRow(db: UsersDb, raw: string): UserRow | null {
  const row = db
    .prepare('SELECT id, username, password_hash FROM users WHERE username = ? COLLATE NOCASE')
    .get(normalizeUsername(raw)) as UserRow | undefined
  return row ?? null
}

export function findUserByUsername(db: UsersDb, raw: string): UserRecord | null {
  const row = findRow(db, raw)
  return row ? toUser(row) : null
}

export function registerUser(
  db: UsersDb,
  rawUsername: string,
  password: string,
): { ok: true; user: UserRecord } | { ok: false; error: RegisterError } {
  const username = rawUsername.trim()
  if (!USERNAME_PATTERN.test(username) || isDemoUsername(normalizeUsername(username))) {
    return { ok: false, error: findRow(db, username) ? 'username_taken' : 'bad_username' }
  }
  if (password.length < PASSWORD_MIN) return { ok: false, error: 'bad_password' }
  if (findRow(db, username)) return { ok: false, error: 'username_taken' }
  const info = db
    .prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)')
    .run(username, hashPassword(password), new Date().toISOString())
  return { ok: true, user: { id: Number(info.lastInsertRowid), username, isDemo: false } }
}

// demo 帳號：密碼留空即可登入。其他帳號：密碼必須正確。
export function verifyLogin(db: UsersDb, rawUsername: string, password: string): UserRecord | null {
  const row = findRow(db, rawUsername)
  if (!row) return null
  if (row.password_hash == null) return isDemoUsername(row.username) ? toUser(row) : null
  return verifyPassword(password, row.password_hash) ? toUser(row) : null
}

export function createSession(db: UsersDb, userId: number, nowMs = Date.now()): string {
  const token = randomBytes(32).toString('hex')
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    userId,
    nowMs + SESSION_TTL_MS,
  )
  return token
}

export function userForToken(db: UsersDb, token: string, nowMs = Date.now()): UserRecord | null {
  if (!token) return null
  const row = db
    .prepare(
      `SELECT users.id, users.username, users.password_hash, sessions.expires_at
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.token = ?`,
    )
    .get(token) as (UserRow & { expires_at: number }) | undefined
  if (!row) return null
  if (row.expires_at <= nowMs) {
    deleteSession(db, token)
    return null
  }
  return toUser(row)
}

export function deleteSession(db: UsersDb, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token)
}

// scrypt + 每人不同的 salt。格式：scrypt$<salt hex>$<hash hex>。
export function hashPassword(password: string): string {
  const salt = randomBytes(16)
  const hash = scryptSync(password, salt, 64)
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split('$')
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false
  const expected = Buffer.from(hashHex, 'hex')
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length)
  return timingSafeEqual(actual, expected)
}

export function saveLastSetup(db: UsersDb, userId: number, setup: LastSetup, nowMs = Date.now()): void {
  db.prepare(
    `INSERT INTO last_setups (user_id, setup_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET setup_json = excluded.setup_json, updated_at = excluded.updated_at`,
  ).run(userId, JSON.stringify(setup), new Date(nowMs).toISOString())
}

export function loadLastSetup(db: UsersDb, userId: number): LastSetup | null {
  const row = db.prepare('SELECT setup_json FROM last_setups WHERE user_id = ?').get(userId) as
    | { setup_json: string }
    | undefined
  if (!row) return null
  try {
    return JSON.parse(row.setup_json) as LastSetup
  } catch {
    return null
  }
}
