import Database from 'better-sqlite3'
import {
  normalizeUsername,
  runMatch,
  letterAt,
  type MatchRecord,
  type MatchSeed,
  type Username,
} from '../src/engine/match.ts'
import { holdExpired } from '../src/engine/hold.ts'
import { AGENT_SYSTEM_PROMPT, agentUserPromptAdopted } from '../src/engine/prompts.ts'
import type { MatchJoinBody } from '../src/engine/routePage.ts'
import { planShareRoute } from '../src/engine/shareRoute.ts'
import { rewriteMatchTheaters, type TheaterRewriteInput } from './theaterLlm.ts'

export type TheaterRewriter = (
  apiKey: string,
  riders: TheaterRewriteInput[],
) => Promise<string[][]>

export type JoinMatchOptions = {
  apiKey?: string
  rewriteTheaters?: TheaterRewriter
  nowMs?: number
}

// 已成交的團不再收人：新的人開一團新的，所以沒有「團滿了」的錯誤。
export type JoinMatchErrorCode = 'walk_circles_miss'

export class JoinMatchError extends Error {
  readonly status = 409 as const
  readonly error: JoinMatchErrorCode

  constructor(error: JoinMatchErrorCode) {
    super(error)
    this.name = 'JoinMatchError'
    this.error = error
  }
}

export function isJoinMatchError(value: unknown): value is JoinMatchError {
  if (typeof value !== 'object' || value === null) return false
  if (!('status' in value) || value.status !== 409) return false
  if (!('error' in value)) return false
  return value.error === 'walk_circles_miss'
}

// 每一團是 matches 表的一列。新的團開始時，舊的團保留（已成交的人還要看結果）。
// match_members 記每團有哪些人，用來找「某人所在的團」。
export type MatchStore = InstanceType<typeof Database>

export function openMatchStore(target: string | MatchStore): MatchStore {
  const db = typeof target === 'string' ? new Database(target) : target
  db.exec(`
    CREATE TABLE IF NOT EXISTS matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      status TEXT NOT NULL,
      record_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS match_members (
      match_id INTEGER NOT NULL REFERENCES matches(id),
      username TEXT NOT NULL COLLATE NOCASE,
      PRIMARY KEY (match_id, username)
    )
  `)
  return db
}

export function emptyMatch(): MatchRecord {
  return {
    id: '',
    status: 'collecting',
    adopted: 'solo',
    joins: [],
    riders: [],
    sharePlan: null,
    lastJoinAt: null,
  }
}

// 最新的一團。還沒有任何團時回傳空的 collecting 團。
export function readMatch(store: MatchStore): MatchRecord {
  const row = store.prepare('SELECT id, record_json FROM matches ORDER BY id DESC LIMIT 1').get() as
    | { id: number; record_json: string }
    | undefined
  return row ? rowToRecord(row) : emptyMatch()
}

// 此人最近加入的那一團。沒加入過時回傳 null。
export function readMatchFor(store: MatchStore, username: Username): MatchRecord | null {
  const row = store
    .prepare(
      `SELECT matches.id, matches.record_json FROM matches
       JOIN match_members ON match_members.match_id = matches.id
       WHERE match_members.username = ?
       ORDER BY matches.id DESC LIMIT 1`,
    )
    .get(normalizeUsername(username)) as { id: number; record_json: string } | undefined
  return row ? rowToRecord(row) : null
}

export function readMatchById(store: MatchStore, id: string): MatchRecord | null {
  const row = store.prepare('SELECT id, record_json FROM matches WHERE id = ?').get(Number(id)) as
    | { id: number; record_json: string }
    | undefined
  return row ? rowToRecord(row) : null
}

function rowToRecord(row: { id: number; record_json: string }): MatchRecord {
  return { ...migrateMatch(JSON.parse(row.record_json) as MatchRecord), id: String(row.id) }
}

// 新的團（id 為空）新增一列，舊的團更新原本那列。回傳帶有 id 的團。
export function writeMatch(store: MatchStore, record: MatchRecord, nowMs = Date.now()): MatchRecord {
  const now = new Date(nowMs).toISOString()
  const save = store.transaction((): MatchRecord => {
    let id = record.id
    if (id && store.prepare('SELECT 1 FROM matches WHERE id = ?').get(Number(id))) {
      store
        .prepare('UPDATE matches SET status = ?, record_json = ?, updated_at = ? WHERE id = ?')
        .run(record.status, JSON.stringify({ ...record, id }), now, Number(id))
    } else {
      const info = store
        .prepare('INSERT INTO matches (status, record_json, created_at, updated_at) VALUES (?, ?, ?, ?)')
        .run(record.status, '{}', now, now)
      id = String(info.lastInsertRowid)
      store.prepare('UPDATE matches SET record_json = ? WHERE id = ?').run(JSON.stringify({ ...record, id }), Number(id))
    }
    store.prepare('DELETE FROM match_members WHERE match_id = ?').run(Number(id))
    const add = store.prepare('INSERT OR IGNORE INTO match_members (match_id, username) VALUES (?, ?)')
    for (const username of memberNames(record)) add.run(Number(id), username)
    return { ...record, id }
  })
  return save()
}

// 舊 collecting 檔把空白 riders 升成 joins。升完後丟掉 riders。
function migrateMatch(raw: MatchRecord): MatchRecord {
  const riders = raw.riders ?? []
  const joins = raw.joins ?? []
  if (raw.status === 'collecting') {
    const lifted = joins.length > 0 ? joins : riders.map(toJoinBody)
    const lastJoinAt =
      raw.lastJoinAt ?? (lifted.length > 0 ? new Date().toISOString() : null)
    return {
      ...raw,
      joins: lifted,
      riders: [],
      sharePlan: null,
      lastJoinAt,
    }
  }
  return {
    ...raw,
    joins: joins.length > 0 ? joins : riders.map(toJoinBody),
    riders,
    sharePlan: raw.sharePlan ?? null,
    lastJoinAt: raw.lastJoinAt ?? null,
  }
}

// demo 用：清掉全部的團。
export function resetMatch(store: MatchStore): void {
  store.exec('DELETE FROM match_members; DELETE FROM matches;')
}

// 正在收人的團等夠久了就成交。回傳最新的一團。
export async function flushHold(
  store: MatchStore,
  options: JoinMatchOptions = {},
): Promise<MatchRecord> {
  const current = readMatch(store)
  if (current.status !== 'collecting' || current.joins.length === 0) return current
  if (!holdExpired(current.joins.length, current.lastJoinAt, nowOf(options))) return current
  return settle(store, current, current.joins, options)
}

// 加入最新的團。最新的團已成交時，開一團新的；已成交的團保留在資料庫。
export async function joinMatch(
  store: MatchStore,
  body: MatchJoinBody,
  options: JoinMatchOptions = {},
): Promise<MatchRecord> {
  const incoming = asJoinBody(body)
  const current = await flushHold(store, options)

  switch (current.status) {
    case 'settled':
    case 'solo':
      return writeMatch(store, collectingRecord([incoming], new Date(nowOf(options)).toISOString()), nowOf(options))
    case 'collecting':
      return addToCollecting(store, current, incoming, options)
    default: {
      const _exhaustive: never = current.status
      return _exhaustive
    }
  }
}

function addToCollecting(
  store: MatchStore,
  current: MatchRecord,
  incoming: MatchJoinBody,
  options: JoinMatchOptions,
): Promise<MatchRecord> {
  const alreadyIn = current.joins.some((join) => join.username === incoming.username)
  const kept = current.joins.filter((join) => join.username !== incoming.username)
  const joins = [...kept, incoming]
  if (!alreadyIn && joins.length > 1 && planShareRoute(joins.map(toShareInput)) == null) {
    throw new JoinMatchError('walk_circles_miss')
  }
  if (alreadyIn) {
    return Promise.resolve(writeMatch(store, { ...collectingRecord(joins, current.lastJoinAt), id: current.id }, nowOf(options)))
  }
  if (joins.length < 4) {
    const record = { ...collectingRecord(joins, new Date(nowOf(options)).toISOString()), id: current.id }
    return Promise.resolve(writeMatch(store, record, nowOf(options)))
  }
  return settle(store, current, joins, options)
}

function nowOf(options: JoinMatchOptions): number {
  return options.nowMs ?? Date.now()
}

// 成交結果寫回同一團（同一個 id）。
async function settle(
  store: MatchStore,
  current: MatchRecord,
  joins: MatchJoinBody[],
  options: JoinMatchOptions,
): Promise<MatchRecord> {
  const record = runMatch(joins.map(toSeed))
  const next = await applyTheaterRewrite(record, options)
  return writeMatch(store, { ...next, id: current.id }, nowOf(options))
}

async function applyTheaterRewrite(
  record: MatchRecord,
  options: JoinMatchOptions,
): Promise<MatchRecord> {
  const apiKey = options.apiKey ?? ''
  if (!apiKey) return record
  const rewrite = options.rewriteTheaters ?? rewriteMatchTheaters
  const inputs: TheaterRewriteInput[] = record.riders.map((rider) => ({
    username: rider.username,
    systemPrompt: AGENT_SYSTEM_PROMPT,
    userPrompt: agentUserPromptAdopted({
      walkMin: rider.finalWalkMin,
      rideMin: rider.finalRideMin,
      fare: rider.finalFare,
      pitch: JSON.stringify(rider.pitch),
      outcome: rider.outcome,
    }),
    fallback: rider.theater,
  }))
  const theaters = await rewrite(apiKey, inputs)
  return {
    ...record,
    riders: record.riders.map((rider, index) => ({
      ...rider,
      theater: theaters[index] ?? rider.theater,
    })),
  }
}

function collectingRecord(joins: MatchJoinBody[], lastJoinAt: string | null): MatchRecord {
  return {
    id: '',
    status: 'collecting',
    adopted: 'solo',
    joins,
    riders: [],
    sharePlan: null,
    lastJoinAt,
  }
}

function memberNames(record: MatchRecord): Username[] {
  switch (record.status) {
    case 'collecting':
      return record.joins.map((join) => join.username)
    case 'settled':
    case 'solo':
      return record.riders.map((rider) => rider.username)
    default: {
      const _exhaustive: never = record.status
      return _exhaustive
    }
  }
}

// 團內代號依加入順序，跟 runMatch 一致。
function toShareInput(body: MatchJoinBody, index: number) {
  return {
    riderId: letterAt(index),
    pickup: body.routePage.pickup,
    dropoff: body.routePage.dropoff,
    originCircle: body.routePage.originCircle,
    destCircle: body.routePage.destCircle,
    maxWalkMin: body.routePage.maxWalkMin,
  }
}

function toJoinBody(rider: Pick<MatchJoinBody, 'username' | 'demand' | 'routePage'>): MatchJoinBody {
  return {
    username: rider.username,
    demand: rider.demand,
    routePage: rider.routePage,
  }
}

function toSeed(body: MatchJoinBody): MatchSeed {
  return {
    username: body.username,
    demand: body.demand,
    routePage: body.routePage,
  }
}

function asJoinBody(body: MatchJoinBody): MatchJoinBody {
  const username = asUsername(body.username)
  if (!username || !body.demand || !body.routePage) {
    throw new Error('bad_request')
  }
  return { username, demand: body.demand, routePage: body.routePage }
}

// 帳號是否存在由 API 檢查（登入 token）。這裡只檢查格式。
function asUsername(raw: unknown): Username | null {
  if (typeof raw !== 'string') return null
  const username = normalizeUsername(raw)
  return username === '' ? null : username
}
