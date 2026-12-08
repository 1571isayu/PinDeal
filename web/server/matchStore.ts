import Database from 'better-sqlite3'
import {
  isDemoUsername,
  needOf,
  normalizeUsername,
  removeRider,
  runMatch,
  shareFits,
  letterAt,
  type MatchRecord,
  type MatchSeed,
  type Username,
} from '../src/engine/match.ts'
import { holdExpired, holdModeFor, holdStateOf, type HoldMode } from '../src/engine/hold.ts'
import { AGENT_SYSTEM_PROMPT, agentUserPromptAdopted } from '../src/engine/prompts.ts'
import type { MatchJoinBody } from '../src/engine/routePage.ts'
import { planShareRoute } from '../src/engine/shareRoute.ts'
import { vehicleFor } from '../src/engine/vehicle.ts'
import { parseDemand } from '../src/engine/parse.ts'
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
    openedAt: null,
    holdMode: 'real',
    trip: null,
  }
}

// 最近有變動的一團（評審頁看這一團）。還沒有任何團時回傳空的 collecting 團。
export function readMatch(store: MatchStore): MatchRecord {
  const row = store.prepare('SELECT id, record_json FROM matches ORDER BY updated_at DESC, id DESC LIMIT 1').get() as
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
export function writeMatch(store: MatchStore, input: MatchRecord, nowMs = Date.now()): MatchRecord {
  const now = new Date(nowMs).toISOString()
  // 第一次寫成 settled 或 solo 時記下成交時間（叫車確認從這裡起算）。
  const record =
    input.status !== 'collecting' && !input.settledAt ? { ...input, settledAt: now } : input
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
      // 第 7 步以前的團沒有這兩個欄位。
      openedAt: raw.openedAt ?? lastJoinAt,
      holdMode: raw.holdMode ?? holdModeOf(lifted),
      trip: null,
    }
  }
  return {
    ...raw,
    joins: joins.length > 0 ? joins : riders.map(toJoinBody),
    riders,
    sharePlan: raw.sharePlan ?? null,
    lastJoinAt: raw.lastJoinAt ?? null,
    openedAt: raw.openedAt ?? null,
    holdMode: raw.holdMode ?? 'real',
    // 第 8 步以前的團沒有整趟資料。
    trip: raw.trip ?? null,
  }
}

// demo 用：清掉全部的團。
export function resetMatch(store: MatchStore): void {
  store.exec('DELETE FROM match_members; DELETE FROM matches;')
}

// 正在收人的團（可能很多團）各自計時，等夠久了就成交。回傳最近有變動的一團。
export async function flushHold(
  store: MatchStore,
  options: JoinMatchOptions = {},
): Promise<MatchRecord> {
  for (const group of collectingGroups(store)) {
    if (group.joins.length === 0) continue
    if (!holdExpired(holdStateOf(group), nowOf(options))) continue
    await settle(store, group, group.joins, options)
  }
  return readMatch(store)
}

// 所有還在收人的團，先開的在前。
export function collectingGroups(store: MatchStore): MatchRecord[] {
  const rows = store
    .prepare("SELECT id, record_json FROM matches WHERE status = 'collecting' ORDER BY id")
    .all() as { id: number; record_json: string }[]
  return rows.map(rowToRecord)
}

// 配對池：新的人加入「步行圈都還有交集、而且他走路最少」的團。
// 走路一樣少時，加入等最久（最早開）的團。沒有團能加入時，自己開一團新的等別人。
// 已在某一團收人中的人重送設定：
// - 團裡還有別人：仍合得來就留在原團（不重設等待時間），否則離開、重新找團
// - 團裡只有自己：有別的團合得來就過去，否則留在原團（不重設等待時間）
export async function joinMatch(
  store: MatchStore,
  body: MatchJoinBody,
  options: JoinMatchOptions = {},
): Promise<MatchRecord> {
  const incoming = asJoinBody(body)
  await flushHold(store, options)
  const nowIso = new Date(nowOf(options)).toISOString()

  const own = collectingGroups(store).find((group) => hasMember(group, incoming.username))
  if (own) {
    const joins = own.joins.map((join) => (sameUser(join.username, incoming.username) ? incoming : join))
    const stayInOwn = () =>
      writeMatch(store, { ...collectingRecord(joins, own.lastJoinAt, own.openedAt), id: own.id }, nowOf(options))
    if (joins.length > 1) {
      if (groupFits(joins)) return stayInOwn()
    } else {
      // 團裡只有自己：有別的團合得來就過去；沒有就留在原團，等待時間不重設。
      const others = collectingGroups(store).filter((group) => group.id !== own.id)
      if (!pickGroup(others, incoming)) return stayInOwn()
    }
    leaveGroup(store, own, incoming.username, options)
  }

  const best = pickGroup(collectingGroups(store), incoming)
  if (!best) return writeMatch(store, collectingRecord([incoming], nowIso, nowIso), nowOf(options))
  const joins = [...best.joins, incoming]
  if (joins.length >= 4) return settle(store, best, joins, options)
  return writeMatch(store, { ...collectingRecord(joins, nowIso, best.openedAt), id: best.id }, nowOf(options))
}

// 合得來：一台車放得下全團（輪椅位、座位、行李），路線排得出來（上車點步行圈有交集就集合，
// 沒有就到門口接），而且 v1 沒有人撞牆（走路、車上多坐的時間都在上限內）。
function groupFits(joins: MatchJoinBody[]): boolean {
  return vehicleFor(joins.map(needOf)) != null && shareFits(joins)
}

// 能加入的團（一台車要放得下）裡，先選「最在意」相同的人多的團，再選此人走路最少的；一樣少時選先開的團（groups 已依開團順序排好）。
// 同樣「最在意」的人數：此人選了優先順序時，團裡有幾個人跟他一樣。沒選時都算 0。
function samePriorityCount(group: MatchRecord, incoming: MatchJoinBody): number {
  const mine = parseDemand(incoming.demand).priority
  if (!mine) return 0
  return group.joins.filter((join) => parseDemand(join.demand).priority === mine).length
}

export function pickGroup(groups: MatchRecord[], incoming: MatchJoinBody): MatchRecord | null {
  let best: { group: MatchRecord; same: number; walkMin: number } | null = null
  for (const group of groups) {
    if (group.joins.length === 0 || group.joins.length >= 4) continue
    const joins = [...group.joins, incoming]
    if (!groupFits(joins)) continue
    const plan = planShareRoute(joins.map(toShareInput))
    const walkMin = plan?.byRider[letterAt(joins.length - 1)]?.walkMin
    if (walkMin == null) continue
    const same = samePriorityCount(group, incoming)
    // 先選「最在意」相同的人比較多的團；一樣多再選走路最少的。
    if (!best || same > best.same || (same === best.same && walkMin < best.walkMin)) best = { group, same, walkMin }
  }
  return best?.group ?? null
}

// 離開收人中的團。團裡沒人了就刪掉這一團。
function leaveGroup(store: MatchStore, group: MatchRecord, username: Username, options: JoinMatchOptions): void {
  const joins = group.joins.filter((join) => !sameUser(join.username, username))
  if (joins.length === 0) {
    deleteGroup(store, group.id)
    return
  }
  writeMatch(store, { ...collectingRecord(joins, group.lastJoinAt, group.openedAt), id: group.id }, nowOf(options))
}

function deleteGroup(store: MatchStore, id: string): void {
  store.prepare('DELETE FROM match_members WHERE match_id = ?').run(Number(id))
  store.prepare('DELETE FROM matches WHERE id = ?').run(Number(id))
}

// 乘客取消：
// - 還在收人：離開這一團（團裡沒人就刪掉）
// - 已成團、還沒叫車：拿掉此人，剩下的人重算（removeRider）
// 回傳此人原本所在的團（取消後的樣子），沒有團時回 null。
export async function leaveMatch(
  store: MatchStore,
  username: Username,
  options: JoinMatchOptions = {},
): Promise<MatchRecord | null> {
  await flushHold(store, options)
  const record = readMatchFor(store, username)
  if (!record) return null
  switch (record.status) {
    case 'collecting':
      leaveGroup(store, record, username, options)
      return readMatchById(store, record.id)
    case 'settled':
    case 'solo': {
      const next = removeRider(record, username, nowOf(options))
      if (next.riders.length === 0) {
        deleteGroup(store, record.id)
        return null
      }
      return writeMatch(store, next, nowOf(options))
    }
    default: {
      const _exhaustive: never = record.status
      return _exhaustive
    }
  }
}

// 不等了，改成自己搭：先離開原本的團，再用同一份設定開一團只有自己的獨乘。
export async function rideSolo(
  store: MatchStore,
  username: Username,
  options: JoinMatchOptions = {},
): Promise<MatchRecord | null> {
  await flushHold(store, options)
  const record = readMatchFor(store, username)
  const join = record?.joins.find((item) => sameUser(item.username, username))
  if (!join) return null
  await leaveMatch(store, username, options)
  return writeMatch(store, { ...runMatch([toSeed(join)], nowOf(options)), id: '', holdMode: holdModeOf([join]) }, nowOf(options))
}

function hasMember(group: MatchRecord, username: Username): boolean {
  return memberNames(group).some((name) => sameUser(name, username))
}

function sameUser(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase()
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
  const record = runMatch(joins.map(toSeed), nowOf(options))
  const next = await applyTheaterRewrite(record, options)
  // 成交後保留等待規則（demo 團的叫車模擬時間會縮短，見 ride.ts）。
  return writeMatch(store, { ...next, id: current.id, holdMode: holdModeOf(joins) }, nowOf(options))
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

// 收人中的團。等待規則依團員決定：全是 demo 帳號用 demo 的等法。
function collectingRecord(joins: MatchJoinBody[], lastJoinAt: string | null, openedAt: string | null): MatchRecord {
  return {
    id: '',
    status: 'collecting',
    adopted: 'solo',
    joins,
    riders: [],
    sharePlan: null,
    lastJoinAt,
    openedAt,
    holdMode: holdModeOf(joins),
    trip: null,
  }
}

function holdModeOf(joins: MatchJoinBody[]): HoldMode {
  return holdModeFor(
    joins.map((join) => join.username),
    (username) => isDemoUsername(normalizeUsername(username)),
  )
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
