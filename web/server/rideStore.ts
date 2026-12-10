import { removeRider, runMatch, type MatchRecord, type MatchRider, type Username } from '../src/engine/match.ts'
import {
  cancelFeeAt,
  CANCEL_FEE_NT,
  CONFIRM_WINDOW_MS,
  dropoffAtMs,
  FREE_CANCEL_MS,
  NO_SHOW_WAIT_MS,
  payableFare,
  pickupAtMs,
  timeScaleOf,
  type RideView,
  type Taxi,
} from '../src/engine/ride.ts'
import { dispatchTaxi } from './fleet.ts'
import { readMatchById, readMatchFor, writeMatch, type MatchStore } from './matchStore.ts'
import { authorize, capture, chargeFee, openPayments, voidPayment } from './payments.ts'

// 叫車流程的資料（規則見 src/engine/ride.ts）：
// - rides：每人每團一列。確認時鎖定的價錢、付款授權、上車與下車。
// - cars：派出去的車。共乘的人同一台；自己搭的人各一台。

type RideRow = {
  matchId: string
  username: string
  status: 'confirmed' | 'boarded' | 'done' | 'cancelled' | 'no_show'
  lockedFare: number
  carId: string | null
  paymentId: number
  fee: number
  charged: number | null
  updatedAt: string
}

type CarRow = {
  id: string
  matchId: string
  taxi: Taxi
  dispatchedAt: string
  scale: number
  boardMin: Record<string, number>
  rideMin: Record<string, number>
}

export function openRides(store: MatchStore): void {
  openPayments(store)
  store.exec(`
    CREATE TABLE IF NOT EXISTS rides (
      match_id TEXT NOT NULL,
      username TEXT NOT NULL COLLATE NOCASE,
      status TEXT NOT NULL,
      locked_fare INTEGER NOT NULL,
      car_id TEXT,
      payment_id INTEGER NOT NULL,
      fee INTEGER NOT NULL DEFAULT 0,
      charged INTEGER,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (match_id, username)
    )
  `)
  store.exec(`
    CREATE TABLE IF NOT EXISTS cars (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      taxi_json TEXT NOT NULL,
      dispatched_at TEXT NOT NULL,
      scale REAL NOT NULL,
      board_min_json TEXT NOT NULL,
      ride_min_json TEXT NOT NULL
    )
  `)
}

// demo 重設時一起清掉叫車資料。
export function resetRides(store: MatchStore): void {
  store.exec('DELETE FROM rides; DELETE FROM cars; DELETE FROM payments')
}

const RIDE_COLUMNS = `match_id AS matchId, username, status, locked_fare AS lockedFare, car_id AS carId,
  payment_id AS paymentId, fee, charged, updated_at AS updatedAt`

function iso(nowMs: number): string {
  return new Date(nowMs).toISOString()
}

function same(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase()
}

function readRide(store: MatchStore, matchId: string, username: string): RideRow | null {
  return (
    (store.prepare(`SELECT ${RIDE_COLUMNS} FROM rides WHERE match_id = ? AND username = ?`).get(matchId, username) as
      | RideRow
      | undefined) ?? null
  )
}

function latestRide(store: MatchStore, username: string): RideRow | null {
  return (
    (store
      .prepare(`SELECT ${RIDE_COLUMNS} FROM rides WHERE username = ? ORDER BY updated_at DESC LIMIT 1`)
      .get(username) as RideRow | undefined) ?? null
  )
}

function ridesOfCar(store: MatchStore, carId: string): RideRow[] {
  return store.prepare(`SELECT ${RIDE_COLUMNS} FROM rides WHERE car_id = ?`).all(carId) as RideRow[]
}

function setRide(store: MatchStore, ride: RideRow, patch: Partial<RideRow>, nowMs: number): void {
  const next = { ...ride, ...patch }
  store
    .prepare(
      `UPDATE rides SET status = ?, car_id = ?, fee = ?, charged = ?, updated_at = ?
       WHERE match_id = ? AND username = ?`,
    )
    .run(next.status, next.carId, next.fee, next.charged, iso(nowMs), ride.matchId, ride.username)
}

function readCar(store: MatchStore, id: string): CarRow | null {
  const row = store
    .prepare(
      `SELECT id, match_id AS matchId, taxi_json, dispatched_at AS dispatchedAt, scale, board_min_json, ride_min_json
       FROM cars WHERE id = ?`,
    )
    .get(id) as
    | {
        id: string
        matchId: string
        taxi_json: string
        dispatchedAt: string
        scale: number
        board_min_json: string
        ride_min_json: string
      }
    | undefined
  if (!row) return null
  return {
    id: row.id,
    matchId: row.matchId,
    taxi: JSON.parse(row.taxi_json) as Taxi,
    dispatchedAt: row.dispatchedAt,
    scale: row.scale,
    boardMin: JSON.parse(row.board_min_json) as Record<string, number>,
    rideMin: JSON.parse(row.ride_min_json) as Record<string, number>,
  }
}

// 派車前，此人會坐哪一台車：共乘的人同一台，自己搭的人自己一台。
function carPlanOf(record: MatchRecord, username: Username): { id: string; riders: MatchRider[] } | null {
  const me = record.riders.find((rider) => same(rider.username, username))
  if (!me) return null
  if (me.outcome === 'share') {
    return { id: `${record.id}:share`, riders: record.riders.filter((rider) => rider.outcome === 'share') }
  }
  return { id: `${record.id}:solo:${me.username}`, riders: [me] }
}

// 同一台車的人都確認了就派車。
function tryDispatch(store: MatchStore, record: MatchRecord, username: Username, nowMs: number): void {
  const plan = carPlanOf(record, username)
  if (!plan || readCar(store, plan.id)) return
  const rides = plan.riders.map((rider) => readRide(store, record.id, rider.username))
  if (rides.some((ride) => ride?.status !== 'confirmed')) return
  const vehicle =
    plan.riders.length > 1
      ? (record.trip?.vehicle ?? 'standard')
      : plan.riders[0]!.routePage.accessible
        ? 'accessible'
        : 'standard'
  const boardMin: Record<string, number> = {}
  const rideMin: Record<string, number> = {}
  for (const rider of plan.riders) {
    boardMin[rider.username] = plan.riders.length > 1 ? (record.trip?.boardMinByRider[rider.riderId] ?? 0) : 0
    rideMin[rider.username] = rider.finalRideMin
  }
  store
    .prepare(
      `INSERT INTO cars (id, match_id, taxi_json, dispatched_at, scale, board_min_json, ride_min_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      plan.id,
      record.id,
      JSON.stringify(dispatchTaxi(plan.id, vehicle)),
      iso(nowMs),
      timeScaleOf(record.holdMode),
      JSON.stringify(boardMin),
      JSON.stringify(rideMin),
    )
  for (const ride of rides) setRide(store, ride!, { carId: plan.id }, nowMs)
}

// 按 Call taxi now：鎖定一口價、付款授權，人到齊就派車。
export function confirmRide(store: MatchStore, username: Username, nowMs = Date.now()): RideView | null {
  advanceRides(store, nowMs)
  const record = readMatchFor(store, username)
  if (!record || record.status === 'collecting') return null
  const me = record.riders.find((rider) => same(rider.username, username))
  if (!me) return null
  if (!readRide(store, record.id, me.username)) {
    const paymentId = authorize(store, me.username, record.id, me.finalFare, nowMs)
    store
      .prepare(
        `INSERT INTO rides (match_id, username, status, locked_fare, car_id, payment_id, fee, charged, updated_at)
         VALUES (?, ?, 'confirmed', ?, NULL, ?, 0, NULL, ?)`,
      )
      .run(record.id, me.username, me.finalFare, paymentId, iso(nowMs))
  }
  tryDispatch(store, record, me.username, nowMs)
  return rideViewFor(store, username, nowMs)
}

// 車到了按 I'm in the taxi。
export function boardRide(store: MatchStore, username: Username, nowMs = Date.now()): RideView | null {
  advanceRides(store, nowMs)
  const ride = latestRide(store, username)
  const car = ride?.carId ? readCar(store, ride.carId) : null
  if (!ride || !car || ride.status !== 'confirmed') return rideViewFor(store, username, nowMs)
  const pickup = pickupAtMs(Date.parse(car.dispatchedAt), car.boardMin[ride.username] ?? 0, car.scale)
  if (nowMs >= pickup) setRide(store, ride, { status: 'boarded' }, nowMs)
  return rideViewFor(store, username, nowMs)
}

// 取消已確認的叫車。已上車的人不能取消。回傳 null 表示此人沒有已確認的叫車（照原本的離開流程）。
export function cancelRide(
  store: MatchStore,
  username: Username,
  nowMs = Date.now(),
): { fee: number } | 'on_board' | null {
  advanceRides(store, nowMs)
  const record = readMatchFor(store, username)
  const ride = record ? readRide(store, record.id, username) : null
  if (!record || !ride) return null
  if (ride.status === 'boarded') return 'on_board'
  if (ride.status !== 'confirmed') return null
  const car = ride.carId ? readCar(store, ride.carId) : null
  const fee = cancelFeeAt(car ? Date.parse(car.dispatchedAt) : null, nowMs)
  dropRide(store, record, ride, 'cancelled', fee, nowMs)
  return { fee }
}

// 取消或沒出現：放掉授權、收取消費、從團裡拿掉（其他人重算，但付的錢不超過確認時的價錢）。
function dropRide(
  store: MatchStore,
  record: MatchRecord,
  ride: RideRow,
  status: 'cancelled' | 'no_show',
  fee: number,
  nowMs: number,
): void {
  voidPayment(store, ride.paymentId, nowMs)
  chargeFee(store, ride.username, record.id, fee, nowMs)
  setRide(store, ride, { status, fee }, nowMs)
  writeMatch(store, removeRider(record, ride.username, nowMs), nowMs)
}

// 依時間推進：確認逾時、沒出現、到達下車點。每次讀取前執行。
export function advanceRides(store: MatchStore, nowMs = Date.now()): void {
  const since = iso(nowMs - 6 * 60 * 60_000)
  const rows = store
    .prepare(`SELECT id FROM matches WHERE status IN ('settled', 'solo') AND updated_at >= ?`)
    .all(since) as { id: number }[]
  for (const { id } of rows) {
    expireUnconfirmed(store, String(id), nowMs)
    advanceCars(store, String(id), nowMs)
  }
}

// 成交 1 分鐘後還沒確認的共乘乘客移出這團，改成一個人的獨乘團（他之後還可以叫車）。
function expireUnconfirmed(store: MatchStore, matchId: string, nowMs: number): void {
  const record = readMatchById(store, matchId)
  if (!record || record.status !== 'settled' || !record.settledAt) return
  if (nowMs - Date.parse(record.settledAt) < CONFIRM_WINDOW_MS) return
  if (readCar(store, `${record.id}:share`)) return
  const late = record.riders.filter(
    (rider) => rider.outcome === 'share' && !readRide(store, record.id, rider.username),
  )
  if (late.length === 0) return
  let next = record
  for (const rider of late) next = removeRider(next, rider.username, nowMs)
  const saved = writeMatch(store, next, nowMs)
  for (const rider of late) {
    const solo = runMatch([{ username: rider.username, demand: rider.demand, routePage: rider.routePage }], nowMs)
    writeMatch(store, { ...solo, id: '', holdMode: record.holdMode }, nowMs)
  }
  for (const rider of saved.riders) tryDispatch(store, saved, rider.username, nowMs)
}

function advanceCars(store: MatchStore, matchId: string, nowMs: number): void {
  const cars = store.prepare('SELECT id FROM cars WHERE match_id = ?').all(matchId) as { id: string }[]
  for (const { id } of cars) {
    const car = readCar(store, id)
    if (!car) continue
    for (const ride of ridesOfCar(store, id)) {
      const pickup = pickupAtMs(Date.parse(car.dispatchedAt), car.boardMin[ride.username] ?? 0, car.scale)
      if (ride.status === 'confirmed' && nowMs > pickup + NO_SHOW_WAIT_MS) {
        const record = readMatchById(store, matchId)
        if (record) dropRide(store, record, ride, 'no_show', CANCEL_FEE_NT, nowMs)
      } else if (ride.status === 'boarded' && nowMs >= dropoffAtMs(pickup, car.rideMin[ride.username] ?? 0, car.scale)) {
        const record = readMatchById(store, matchId)
        const current = record?.riders.find((rider) => same(rider.username, ride.username))?.finalFare
        const charged = capture(store, ride.paymentId, payableFare(ride.lockedFare, current ?? ride.lockedFare), nowMs)
        setRide(store, ride, { status: 'done', charged }, nowMs)
      }
    }
  }
}

// 給此人看的叫車狀態。沒有成交或還在收人時回 null。
export function rideViewFor(store: MatchStore, username: Username, nowMs = Date.now()): RideView | null {
  advanceRides(store, nowMs)
  const record = readMatchFor(store, username)
  if (record?.status === 'collecting') return null
  const latest = latestRide(store, username)
  const settledMs = record?.settledAt ? Date.parse(record.settledAt) : 0
  if (latest && (!record || Date.parse(latest.updatedAt) >= settledMs) && latest.matchId !== record?.id) {
    return viewOfRide(store, latest, null, nowMs)
  }
  if (!record) return null
  const me = record.riders.find((rider) => same(rider.username, username))
  if (!me) return null
  const ride = readRide(store, record.id, me.username)
  if (ride) return viewOfRide(store, ride, record, nowMs)

  const plan = carPlanOf(record, me.username)
  const sharing = me.outcome === 'share'
  return {
    matchId: record.id,
    status: 'unconfirmed',
    lockedFare: null,
    payable: me.finalFare,
    fee: 0,
    charged: null,
    confirmDeadline: sharing && record.settledAt ? iso(settledMs + CONFIRM_WINDOW_MS) : null,
    dispatchedAt: null,
    freeCancelUntil: null,
    pickupAt: null,
    boardDeadline: null,
    dropoffAt: null,
    taxi: null,
    waitingFor: (plan?.riders ?? []).filter(
      (rider) => !same(rider.username, me.username) && !readRide(store, record.id, rider.username),
    ).length,
  }
}

function viewOfRide(store: MatchStore, ride: RideRow, record: MatchRecord | null, nowMs: number): RideView {
  const car = ride.carId ? readCar(store, ride.carId) : null
  const current = record?.riders.find((rider) => same(rider.username, ride.username))?.finalFare ?? ride.lockedFare
  const dispatchedMs = car ? Date.parse(car.dispatchedAt) : null
  const pickup = car && dispatchedMs != null ? pickupAtMs(dispatchedMs, car.boardMin[ride.username] ?? 0, car.scale) : null
  const dropoff = car && pickup != null ? dropoffAtMs(pickup, car.rideMin[ride.username] ?? 0, car.scale) : null
  const plan = record ? carPlanOf(record, ride.username) : null
  const waitingFor = car
    ? 0
    : (plan?.riders ?? []).filter(
        (rider) => !same(rider.username, ride.username) && readRide(store, ride.matchId, rider.username)?.status !== 'confirmed',
      ).length
  return {
    matchId: ride.matchId,
    status: statusOf(ride, car != null, pickup, nowMs),
    lockedFare: ride.lockedFare,
    payable: payableFare(ride.lockedFare, current),
    fee: ride.fee,
    charged: ride.charged,
    confirmDeadline: null,
    dispatchedAt: car?.dispatchedAt ?? null,
    freeCancelUntil: dispatchedMs != null ? iso(dispatchedMs + FREE_CANCEL_MS) : null,
    pickupAt: pickup != null ? iso(pickup) : null,
    boardDeadline: pickup != null ? iso(pickup + NO_SHOW_WAIT_MS) : null,
    dropoffAt: dropoff != null ? iso(dropoff) : null,
    taxi: car?.taxi ?? null,
    waitingFor,
    timeScale: car?.scale ?? 1,
  }
}

function statusOf(ride: RideRow, dispatched: boolean, pickup: number | null, nowMs: number): RideView['status'] {
  switch (ride.status) {
    case 'confirmed':
      if (!dispatched) return 'waiting_others'
      return pickup != null && nowMs >= pickup ? 'arrived' : 'dispatched'
    case 'boarded':
      return 'on_board'
    case 'done':
    case 'cancelled':
    case 'no_show':
      return ride.status
    default: {
      const _exhaustive: never = ride.status
      return _exhaustive
    }
  }
}
