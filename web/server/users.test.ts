import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  SESSION_TTL_MS,
  createSession,
  deleteSession,
  findUserByUsername,
  hashPassword,
  openUsersDb,
  registerUser,
  seedUsers,
  userForToken,
  verifyLogin,
  verifyPassword,
} from './users.ts'

let dir: string
let db: ReturnType<typeof openUsersDb>

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'pindeal-users-'))
  db = openUsersDb(path.join(dir, 'users.sqlite'))
  seedUsers(db)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('seedUsers', () => {
  it('建立 4 個 demo 帳號，名稱用正規大小寫', () => {
    const rows = db.prepare('SELECT username FROM users ORDER BY username').all() as { username: string }[]
    expect(rows.map((row) => row.username)).toEqual(['Chiang', 'Lin', 'Yang', 'Yu'])
  })

  it('不寫到真正的 storage 資料庫', () => {
    expect(db.name.includes(`${path.sep}storage${path.sep}users.sqlite`)).toBe(false)
  })

  it('重複執行不會多出帳號', () => {
    seedUsers(db)
    expect((db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n).toBe(4)
  })
})

describe('findUserByUsername', () => {
  it('大小寫不分，回傳正規名稱與 demo 標記', () => {
    expect(findUserByUsername(db, 'yang')).toEqual({ id: expect.any(Number), username: 'Yang', isDemo: true })
  })

  it('不存在的帳號回 null', () => {
    expect(findUserByUsername(db, 'Chen')).toBeNull()
  })
})

describe('密碼雜湊', () => {
  it('同一個密碼每次雜湊結果不同（salt 不同）', () => {
    expect(hashPassword('secret123')).not.toBe(hashPassword('secret123'))
  })

  it('不存明碼', () => {
    expect(hashPassword('secret123')).not.toContain('secret123')
  })

  it('正確密碼通過，錯誤密碼不通過', () => {
    const stored = hashPassword('secret123')
    expect(verifyPassword('secret123', stored)).toBe(true)
    expect(verifyPassword('secret124', stored)).toBe(false)
  })

  it('格式不對的雜湊不通過', () => {
    expect(verifyPassword('secret123', 'plain')).toBe(false)
  })
})

describe('registerUser', () => {
  it('合法的帳號與密碼可以註冊', () => {
    const result = registerUser(db, 'mia_01', 'secret123')
    expect(result).toEqual({ ok: true, user: { id: expect.any(Number), username: 'mia_01', isDemo: false } })
  })

  it('帳號格式不對時回 bad_username', () => {
    for (const name of ['ab', 'a'.repeat(21), 'has space', '中文名', '']) {
      expect(registerUser(db, name, 'secret123')).toEqual({ ok: false, error: 'bad_username' })
    }
  })

  it('密碼太短時回 bad_password', () => {
    expect(registerUser(db, 'mia_01', 'short')).toEqual({ ok: false, error: 'bad_password' })
  })

  it('帳號已存在時回 username_taken，大小寫不分', () => {
    registerUser(db, 'mia_01', 'secret123')
    expect(registerUser(db, 'MIA_01', 'secret123')).toEqual({ ok: false, error: 'username_taken' })
  })

  it('不能註冊 demo 帳號的名稱', () => {
    expect(registerUser(db, 'yu', 'secret123')).toEqual({ ok: false, error: 'username_taken' })
  })
})

describe('verifyLogin', () => {
  it('demo 帳號不需密碼', () => {
    expect(verifyLogin(db, 'lin', '')?.username).toBe('Lin')
  })

  it('一般帳號密碼正確才通過', () => {
    registerUser(db, 'mia_01', 'secret123')
    expect(verifyLogin(db, 'mia_01', 'secret123')?.username).toBe('mia_01')
    expect(verifyLogin(db, 'mia_01', 'wrong-pass')).toBeNull()
    expect(verifyLogin(db, 'mia_01', '')).toBeNull()
  })

  it('不存在的帳號不通過', () => {
    expect(verifyLogin(db, 'nobody', 'secret123')).toBeNull()
  })
})

describe('登入 token', () => {
  it('token 對到帳號', () => {
    const user = findUserByUsername(db, 'Yu')!
    expect(userForToken(db, createSession(db, user.id))?.username).toBe('Yu')
  })

  it('每次登入的 token 不同', () => {
    const user = findUserByUsername(db, 'Yu')!
    expect(createSession(db, user.id)).not.toBe(createSession(db, user.id))
  })

  it('空的或不存在的 token 回 null', () => {
    expect(userForToken(db, '')).toBeNull()
    expect(userForToken(db, 'nope')).toBeNull()
  })

  it('過期的 token 回 null，並被刪除', () => {
    const user = findUserByUsername(db, 'Yu')!
    const token = createSession(db, user.id, 0)
    expect(userForToken(db, token, SESSION_TTL_MS + 1)).toBeNull()
    expect(db.prepare('SELECT token FROM sessions WHERE token = ?').get(token)).toBeUndefined()
  })

  it('登出後 token 失效', () => {
    const user = findUserByUsername(db, 'Yu')!
    const token = createSession(db, user.id)
    deleteSession(db, token)
    expect(userForToken(db, token)).toBeNull()
  })
})

describe('舊資料庫升級', () => {
  it('只有 id 與 username 的舊表會補上新欄位，舊帳號保留', () => {
    const oldPath = path.join(dir, 'old.sqlite')
    const old = new Database(oldPath)
    old.exec('CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE)')
    old.prepare('INSERT INTO users (username) VALUES (?)').run('Yu')
    old.close()

    const upgraded = openUsersDb(oldPath)
    expect(verifyLogin(upgraded, 'Yu', '')?.username).toBe('Yu')
    expect(registerUser(upgraded, 'mia_01', 'secret123').ok).toBe(true)
    upgraded.close()
  })
})
