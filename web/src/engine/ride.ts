import type { VehicleId } from './vehicle.ts'

// 叫車、一口價、取消費的規則。伺服器（server/rideStore.ts）照這裡的規則執行，前端讀 RideView 顯示。
//
// 流程：
// 1. 協商成交後，每個人按「Call taxi now」確認一口價（lockedFare），付款先授權不扣款。
// 2. 同一台車的人都確認了才派車。成交後 1 分鐘還沒確認的人移出這團，改自己搭。
// 3. 車到此人的上車點後，此人按「I'm in the taxi」上車。等 3 分鐘沒上車算沒出現，收取消費。
// 4. 到下車點後扣款：付「確認時的價錢」與「現在的價錢」較低的那個。
//    有人退出時其他人的車資會重算；變貴由平台吸收，變便宜就付比較少。
//
// 取消費照台灣叫車平台的業界標準：派車 3 分鐘內取消免費；之後取消或沒出現收 NT$40。

export const CONFIRM_WINDOW_MS = 60_000
export const FREE_CANCEL_MS = 3 * 60_000
export const NO_SHOW_WAIT_MS = 3 * 60_000
export const CANCEL_FEE_NT = 40

// 模擬車隊：派車後幾分鐘到第一個上車點。
export const TAXI_ETA_MIN = 4
// demo 團的模擬時間（車子開過來、開到下車點）縮成 1/10，評審不用真的等。規則的時間不縮。
export const DEMO_TIME_SCALE = 0.1

export type RideStatus =
  // 還沒按 Call taxi now。
  | 'unconfirmed'
  // 已確認，等同車的人確認。
  | 'waiting_others'
  // 已派車，車子開過來。
  | 'dispatched'
  // 車子到此人的上車點，等此人上車。
  | 'arrived'
  | 'on_board'
  | 'done'
  | 'cancelled'
  | 'no_show'

export type Taxi = {
  plate: string
  model: string
  color: string
  year: number
  driverName: string
  driverLicense: string
  rating: number
  accessible: boolean
  // 車種。舊資料沒有這個欄位時當一般計程車。
  vehicle?: VehicleId
}

export type RideView = {
  matchId: string
  status: RideStatus
  // 確認時鎖定的價錢。還沒確認時為 null。
  lockedFare: number | null
  // 現在要付的錢：min(lockedFare, 目前的車資)。還沒確認時為目前的車資。
  payable: number
  // 取消費（取消或沒出現時才有）。
  fee: number
  // 已扣款的金額（下車後）。
  charged: number | null
  // 以下時間都是 ISO 字串，沒有時為 null。
  confirmDeadline: string | null
  dispatchedAt: string | null
  freeCancelUntil: string | null
  pickupAt: string | null
  boardDeadline: string | null
  dropoffAt: string | null
  taxi: Taxi | null
  // 同一台車還有幾個人沒確認（不含自己）。
  waitingFor: number
  // 模擬時間的倍數：demo 團是 0.1（車子開過來、開到下車點都快 10 倍）。沒有時當 1。
  timeScale?: number
}

export function payableFare(lockedFare: number | null, currentFare: number): number {
  return lockedFare == null ? currentFare : Math.min(lockedFare, currentFare)
}

// 現在取消要付多少取消費。還沒派車或派車 3 分鐘內免費。
export function cancelFeeAt(dispatchedAtMs: number | null, nowMs: number): number {
  if (dispatchedAtMs == null) return 0
  return nowMs - dispatchedAtMs <= FREE_CANCEL_MS ? 0 : CANCEL_FEE_NT
}

export function timeScaleOf(holdMode: 'demo' | 'real'): number {
  return holdMode === 'demo' ? DEMO_TIME_SCALE : 1
}

// 車子到此人上車點的時間：派車 + 車子開過來 + 從第一站開到此人的站。
export function pickupAtMs(dispatchedAtMs: number, boardMin: number, scale: number): number {
  return dispatchedAtMs + (TAXI_ETA_MIN + boardMin) * scale * 60_000
}

export function dropoffAtMs(pickupMs: number, rideMin: number, scale: number): number {
  return pickupMs + rideMin * scale * 60_000
}
