import type { MatchRecord } from '../src/engine/match.ts'
import type { MatchStore } from './matchStore.ts'

// 測試用：把一團（可以是舊格式）直接寫進資料庫，當成最新的一團。
export function seedMatch(store: MatchStore, raw: unknown): void {
  const record = raw as Partial<MatchRecord>
  const now = new Date().toISOString()
  const info = store
    .prepare('INSERT INTO matches (status, record_json, created_at, updated_at) VALUES (?, ?, ?, ?)')
    .run(record.status ?? 'collecting', JSON.stringify(raw), now, now)
  const names = [...(record.joins ?? []), ...(record.riders ?? [])].map((item) => item.username)
  const add = store.prepare('INSERT OR IGNORE INTO match_members (match_id, username) VALUES (?, ?)')
  for (const name of names) add.run(Number(info.lastInsertRowid), name)
}
