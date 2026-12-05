import type { MatchStore } from './matchStore.ts'

// 模擬金流（測試模式）。之後換成真的金流（例如 TapPay、LINE Pay）時，只要換掉這個檔案的內部。
// 流程跟信用卡一樣：
// - authorize：確認一口價時先授權（佔額度，不扣款）
// - capture：下車後照實際要付的金額扣款（不超過授權金額）
// - voidPayment：取消時放掉授權
// - chargeFee：取消費直接扣款

export type PaymentKind = 'fare' | 'cancel_fee'
export type PaymentStatus = 'authorized' | 'captured' | 'voided'

export type Payment = {
  id: number
  username: string
  matchId: string
  kind: PaymentKind
  amount: number
  status: PaymentStatus
}

export function openPayments(store: MatchStore): void {
  store.exec(`
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL COLLATE NOCASE,
      match_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)
}

function isoOf(nowMs: number): string {
  return new Date(nowMs).toISOString()
}

export function authorize(store: MatchStore, username: string, matchId: string, amount: number, nowMs: number): number {
  const now = isoOf(nowMs)
  const info = store
    .prepare(
      `INSERT INTO payments (username, match_id, kind, amount, status, created_at, updated_at)
       VALUES (?, ?, 'fare', ?, 'authorized', ?, ?)`,
    )
    .run(username, matchId, amount, now, now)
  return Number(info.lastInsertRowid)
}

// 扣款金額不超過授權金額。回傳實際扣款金額。
export function capture(store: MatchStore, paymentId: number, amount: number, nowMs: number): number {
  const payment = readPayment(store, paymentId)
  if (!payment || payment.status !== 'authorized') return payment?.status === 'captured' ? payment.amount : 0
  const charged = Math.min(payment.amount, Math.max(0, amount))
  store
    .prepare(`UPDATE payments SET amount = ?, status = 'captured', updated_at = ? WHERE id = ?`)
    .run(charged, isoOf(nowMs), paymentId)
  return charged
}

export function voidPayment(store: MatchStore, paymentId: number, nowMs: number): void {
  store
    .prepare(`UPDATE payments SET status = 'voided', updated_at = ? WHERE id = ? AND status = 'authorized'`)
    .run(isoOf(nowMs), paymentId)
}

export function chargeFee(store: MatchStore, username: string, matchId: string, amount: number, nowMs: number): void {
  if (amount <= 0) return
  const now = isoOf(nowMs)
  store
    .prepare(
      `INSERT INTO payments (username, match_id, kind, amount, status, created_at, updated_at)
       VALUES (?, ?, 'cancel_fee', ?, 'captured', ?, ?)`,
    )
    .run(username, matchId, amount, now, now)
}

export function readPayment(store: MatchStore, id: number): Payment | null {
  const row = store
    .prepare('SELECT id, username, match_id AS matchId, kind, amount, status FROM payments WHERE id = ?')
    .get(id) as Payment | undefined
  return row ?? null
}

export function paymentsFor(store: MatchStore, username: string): Payment[] {
  return store
    .prepare(
      'SELECT id, username, match_id AS matchId, kind, amount, status FROM payments WHERE username = ? ORDER BY id',
    )
    .all(username) as Payment[]
}
