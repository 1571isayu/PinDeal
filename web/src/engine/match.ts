import type { DemoUsername, Priority, RiderDemand, RiderId, StructuredDemand, Username } from '../types.ts'
import type { HoldMode } from './hold.ts'
import { parseDemand } from './parse.ts'
import type { MatchJoinBody, RoutePageSnapshot } from './routePage.ts'
import { planShareRoute, type ShareRoutePlan } from './shareRoute.ts'
import { sharedTrip } from './sharedTrip.ts'
import { soloMeter } from './taxiTariff.ts'
import { fitVehicle, vehicleFor, type VehicleId, type VehicleNeed } from './vehicle.ts'
import { buildTheater } from './theater.ts'
import { applyPlanPitch, tidyLoneStops, type PitchResult, type PlanPitch } from './v2Plan.ts'

export type { Username }

export type SurplusAxis = 'fare' | 'walk' | 'ride' | 'ontime'

export type OfferSlice = {
  walkMin: number
  rideMin: number
  fare: number
  soloFare: number
  soloRideMin: number
  accessible: boolean
  luggageOk: boolean
}

export type Pitch = {
  axis: SurplusAxis
  give: SurplusAxis
  note: string
}

export type MatchStatus = 'collecting' | 'settled' | 'solo'

export type MatchRider = {
  username: Username
  riderId: RiderId
  routePage: RoutePageSnapshot
  demand: RiderDemand
  structured: StructuredDemand
  v1: OfferSlice
  v2: OfferSlice
  scoreV1: number
  scoreV2: number
  // null：乘客沒有寫出優先順序，代理人不提出 pitch。
  pitch: Pitch | null
  // true：此 pitch 會讓某人撞牆，仲裁沒有採用。
  pitchHeld: boolean
  // true：此 pitch 在這一團做不到（例如已經在門口上車、附近沒有別的站可以走過去），沒有改任何東西。
  pitchUnused?: boolean
  // 此欄只給該名乘客讀。其他乘客的畫面不得讀。
  theater: string[]
  kicked: boolean
  outcome: 'share' | 'solo'
  finalWalkMin: number
  finalRideMin: number
  finalFare: number
}

export type MatchRecord = {
  id: string
  status: MatchStatus
  adopted: 'v1' | 'v2' | 'solo'
  joins: MatchJoinBody[]
  riders: MatchRider[]
  sharePlan: ShareRoutePlan | null
  lastJoinAt: string | null
  // 開始收人的時間。一般帳號的團從這裡起算最多等 HOLD_MAX_WAIT_MS。
  openedAt: string | null
  // 等待規則：見 hold.ts。
  holdMode: HoldMode
  // 第一次寫成 settled 或 solo 的時間。叫車確認的 1 分鐘從這裡起算（ride.ts）。
  settledAt?: string | null
  // 成團後整趟共乘的距離、時間、總車資（一台車一次跳表）。沒有共乘時為 null。
  trip: TripSummary | null
}

export function needOf(rider: { routePage: RoutePageSnapshot }): VehicleNeed {
  return { accessible: rider.routePage.accessible, bags: rider.routePage.bags }
}

export type TripSummary = {
  distanceKm: number
  durationMin: number
  meter: number
  tariffId: string
  // 叫哪一種車（依全團需求）。
  vehicle: VehicleId
  // 車子從第一個上車點出發後，幾分鐘到每個人的上車點。
  boardMinByRider: Partial<Record<RiderId, number>>
}

export type MatchSeed = {
  username: Username
  demand: RiderDemand
  routePage: RoutePageSnapshot
}

export type WallInput = {
  maxWalkMin: number
  maxDetourMin: number
  accessibility: boolean
  luggageCount: number
}

// demo 帳號。不需密碼。
export const USERNAMES: DemoUsername[] = ['Yu', 'Isa', 'Lin', 'Maggie']

// demo 帳號對應 data.ts 的人設。不是團內代號：團內代號依加入順序決定，見 RIDER_LETTERS。
export const USERNAME_TO_RIDER: Record<DemoUsername, RiderId> = {
  Yu: 'A',
  Lin: 'B',
  Isa: 'C',
  Maggie: 'D',
}

// v2 的車資交換：提出要求的人 v1 車資的 3%（至少 NT$1）。長程多換一點，短程少換一點。
export const FARE_NUDGE_RATE = 0.03

export function fareNudgeOf(v1Fare: number): number {
  return Math.max(1, Math.round(v1Fare * FARE_NUDGE_RATE))
}

// 團內代號依加入順序：第 1 人 A，第 2 人 B，以此類推。
export const RIDER_LETTERS: RiderId[] = ['A', 'B', 'C', 'D']

export function letterAt(index: number): RiderId {
  const letter = RIDER_LETTERS[index]
  if (!letter) throw new Error('match_full')
  return letter
}

export function isDemoUsername(value: string): value is DemoUsername {
  return USERNAMES.some((name) => name === value)
}

// demo 帳號回傳人設代號；其他帳號回傳 null。
export function demoPresetFor(username: string): RiderId | null {
  const name = normalizeUsername(username)
  return isDemoUsername(name) ? USERNAME_TO_RIDER[name] : null
}

export function normalizeUsername(raw: string): string {
  const trimmed = raw.trim()
  const hit = USERNAMES.find((name) => name.toLowerCase() === trimmed.toLowerCase())
  return hit ?? trimmed
}

export function usernameForRider(id: RiderId): DemoUsername {
  switch (id) {
    case 'A':
      return 'Yu'
    case 'B':
      return 'Lin'
    case 'C':
      return 'Isa'
    case 'D':
      return 'Maggie'
    default: {
      const _exhaustive: never = id
      return _exhaustive
    }
  }
}

// wall：walkMin > maxWalkMin。rideMin > soloRideMin + maxDetourMin。需要 accessibility 但 accessible 為 false。luggageCount >= 2 但 luggageOk 為 false。fare >= soloFare。任一成立即踢出。
export function hitsWall(offer: OfferSlice, walls: WallInput): boolean {
  if (offer.walkMin > walls.maxWalkMin) return true
  if (offer.rideMin > offer.soloRideMin + walls.maxDetourMin) return true
  if (offer.fare >= offer.soloFare) return true
  if (walls.accessibility && !offer.accessible) return true
  if (walls.luggageCount >= 2 && !offer.luggageOk) return true
  return false
}

// 代理人替本人打分數：省錢、時間餘裕、走路餘裕三項加權平均。
// 「我最在意」的那一項權重 2，其他 1；沒有特別時三項一樣重。
// 準時看的是抵達時間（走路＋坐車），所以時間與走路兩項權重都是 2；少繞路只看坐車時間。
export function scoreOffer(offer: OfferSlice, walls: WallInput, priority: Priority | null = null): number {
  if (hitsWall(offer, walls)) return 0
  const money = unitRatio(offer.soloFare - offer.fare, offer.soloFare)
  const timeSlack = unitRatio(
    offer.soloRideMin + walls.maxDetourMin - offer.rideMin,
    walls.maxDetourMin,
  )
  const walkSlack = unitRatio(walls.maxWalkMin - offer.walkMin, walls.maxWalkMin)
  const weightMoney = priority === 'price' ? 2 : 1
  const weightTime = priority === 'time' || priority === 'direct' ? 2 : 1
  const weightWalk = priority === 'walk' || priority === 'time' ? 2 : 1
  return (
    (money * weightMoney + timeSlack * weightTime + walkSlack * weightWalk) / (weightMoney + weightTime + weightWalk)
  )
}

export function majorityNeeded(riderCount: number): number {
  if (riderCount <= 1) return riderCount
  if (riderCount === 2) return 2
  if (riderCount === 3) return 2
  return 3
}

export function adoptVersion(scoreV1: number[], scoreV2: number[]): 'v1' | 'v2' {
  const yes = scoreV2.filter((value, index) => value > (scoreV1[index] ?? 0)).length
  return yes >= majorityNeeded(scoreV1.length) ? 'v2' : 'v1'
}

export function splitBySolo(soloFares: number[], totalMeter: number): number[] {
  if (soloFares.length === 0) return []
  const sum = soloFares.reduce((acc, fare) => acc + fare, 0)
  if (sum <= 0) {
    const even = Math.floor(totalMeter / soloFares.length)
    const fares = soloFares.map(() => even)
    fares[fares.length - 1] = totalMeter - even * (soloFares.length - 1)
    return fares
  }
  const fares = soloFares.map((solo, index) =>
    index === soloFares.length - 1 ? 0 : Math.round((totalMeter * solo) / sum),
  )
  const head = fares.slice(0, -1).reduce((acc, fare) => acc + fare, 0)
  fares[fares.length - 1] = totalMeter - head
  return fares
}

// 沒有優先順序時回傳 null：代理人不替此人要求任何東西。
export function pitchFromDemand(demand: RiderDemand): Pitch | null {
  const priority = parseDemand(demand).priority
  if (priority == null) return null
  switch (priority) {
    case 'time':
      return { axis: 'ontime', give: 'fare', note: 'Keep this rider on time. Fare can move.' }
    case 'price':
      return { axis: 'fare', give: 'walk', note: 'Push fare down. Walk can increase.' }
    case 'walk':
      return { axis: 'walk', give: 'fare', note: 'Keep the walk short. Fare can move.' }
    case 'direct':
      return { axis: 'ride', give: 'fare', note: 'Keep the ride short. Fare can move.' }
    default: {
      const _exhaustive: never = priority
      return _exhaustive
    }
  }
}

// atMs：上車時間，用來判斷夜間加成。
// 配對池用：這些人能不能一起坐一台車（車子放得下、路線排得出來、v1 沒有人撞牆）。
export function shareFits(seeds: MatchSeed[], atMs: number = Date.now()): boolean {
  if (seeds.length < 2) return true
  const fitted = fitV1(seeds.map((seed, index) => prepareRider(seed, index, atMs)), atMs)
  return fitted != null && fitted.dropped.length === 0
}

export function runMatch(seeds: MatchSeed[], atMs: number = Date.now()): MatchRecord {
  const prepared = seeds.map((seed, index) => prepareRider(seed, index, atMs))
  const joins = prepared.map(toJoin)
  if (prepared.length < 2) {
    return {
      id: 'current',
      status: 'solo',
      adopted: 'solo',
      joins,
      riders: prepared.map((rider) => withTheater(toSolo(rider))),
      sharePlan: null,
      lastJoinAt: null,
      openedAt: null,
      holdMode: 'real',
      trip: null,
    }
  }

  const fitted = fitV1(prepared, atMs)
  const plan = fitted?.plan ?? null
  if (!fitted || !plan) {
    return {
      id: 'current',
      status: 'solo',
      adopted: 'solo',
      joins,
      riders: prepared.map((rider) => withTheater(toSolo(rider))),
      sharePlan: null,
      lastJoinAt: null,
      openedAt: null,
      holdMode: 'real',
      trip: null,
    }
  }

  const v2 = assignV2(fitted.v1, plan, atMs)
  const scored = scoreBothVersions(v2.riders)
  const adopted = adoptVersion(
    scored.map((rider) => rider.scoreV1),
    scored.map((rider) => rider.scoreV2),
  )
  const opened = scored.map((rider) => applyAdopted(rider, adopted))
  // 採用 v2 時，路線與集合點也換成 v2 的（v2 真的改了停靠站）。
  const adoptedPlan = adopted === 'v2' ? v2.plan : plan
  const negotiated = silentRecompute(
    opened,
    adoptedPlan,
    atMs,
    summaryOf(sharedTrip(fitted.v1, adoptedPlan, atMs), fitted.v1),
  )
  // 依原本的加入順序放回 v1 就撞牆、沒參加協商的人。
  const recomputed = {
    ...negotiated,
    riders: prepared.map(
      (rider) =>
        negotiated.riders.find((item) => item.riderId === rider.riderId) ??
        fitted.dropped.find((item) => item.riderId === rider.riderId)!,
    ),
  }
  const remaining = recomputed.riders.filter((rider) => !rider.kicked)
  if (remaining.length < 2) {
    return {
      id: 'current',
      status: 'solo',
      adopted: 'solo',
      joins,
      riders: recomputed.riders.map((rider) => withTheater(toSolo(rider))),
      sharePlan: null,
      lastJoinAt: null,
      openedAt: null,
      holdMode: 'real',
      trip: null,
    }
  }
  return {
    id: 'current',
    status: 'settled',
    adopted,
    joins,
    riders: recomputed.riders.map((rider) => withTheater(rider)),
    sharePlan: recomputed.sharePlan,
    trip: recomputed.trip,
    lastJoinAt: null,
    openedAt: null,
    holdMode: 'real',
  }
}

// 有人在成團後、叫車前取消：把他拿掉，剩下的人重算。
// 重算跟牆踢後一樣：新的走廊計畫、依獨乘價比例分新的總額、再檢查一次牆。
// 剩不到 2 人共乘時，全團改成各自獨乘。
export function removeRider(record: MatchRecord, username: Username, atMs: number = Date.now()): MatchRecord {
  const isMe = (name: string) => name.toLowerCase() === username.toLowerCase()
  const joins = record.joins.filter((join) => !isMe(join.username))
  const others = record.riders.filter((rider) => !isMe(rider.username))
  const allSolo = (): MatchRecord => ({
    ...record,
    status: 'solo',
    adopted: 'solo',
    joins,
    riders: others.map((rider) => withTheater(toSolo(rider))),
    sharePlan: null,
    trip: null,
  })
  const sharing = others.filter((rider) => rider.outcome === 'share' && !rider.kicked)
  if (sharing.length < 2) return allSolo()
  const plan = sharePlanOf(sharing)
  if (!plan) return allSolo()

  const resplit = resplitShare(others, sharing, plan, atMs)
  const recomputed = silentRecompute(resplit.riders, plan, atMs, resplit.trip)
  if (recomputed.riders.filter((rider) => !rider.kicked).length < 2) return allSolo()
  return {
    ...record,
    joins,
    riders: recomputed.riders.map((rider) => withTheater(rider)),
    sharePlan: recomputed.sharePlan,
    trip: recomputed.trip,
  }
}

// 共乘的人照新的一趟車重算：總車資照獨乘價比例分；步行與乘車時間照新的計畫與路線。
function resplitShare(
  all: MatchRider[],
  sharing: MatchRider[],
  plan: ShareRoutePlan,
  atMs: number,
): { riders: MatchRider[]; trip: TripSummary } {
  const trip = sharedTrip(sharing, plan, atMs)
  const fares = splitBySolo(
    sharing.map((rider) => rider.v1.soloFare),
    trip.meter,
  )
  const riders = all.map((rider) => {
    const index = sharing.indexOf(rider)
    if (index === -1) return rider
    return {
      ...rider,
      outcome: 'share' as const,
      finalWalkMin: plan.byRider[rider.riderId]?.walkMin ?? rider.finalWalkMin,
      finalRideMin: trip.rideMinByRider[rider.riderId] ?? rider.finalRideMin,
      finalFare: fares[index] ?? rider.finalFare,
    }
  })
  return { riders, trip: summaryOf(trip, sharing) }
}

function summaryOf(trip: ReturnType<typeof sharedTrip>, riders: MatchRider[]): TripSummary {
  return {
    distanceKm: trip.distanceKm,
    durationMin: trip.durationMin,
    meter: trip.meter,
    tariffId: trip.tariffId,
    vehicle: vehicleFor(riders.map(needOf))?.id ?? 'standard',
    boardMinByRider: trip.boardMinByRider,
  }
}

function unitRatio(numer: number, denom: number): number {
  if (denom <= 0) return numer >= 0 ? 1 : 0
  return Math.min(1, Math.max(0, numer / denom))
}

// 自己搭的車資：上車地點的費率，此人自己路線的距離與時間。
function soloFareFromPage(page: RoutePageSnapshot, atMs: number): number {
  return soloMeter({
    pickup: page.pickup,
    distanceKm: page.soloDistanceKm,
    durationMin: page.soloDurationMin,
    atMs,
  })
}

function wallsOf(page: RoutePageSnapshot): WallInput {
  return {
    maxWalkMin: page.maxWalkMin,
    maxDetourMin: page.extraTimeMin,
    accessibility: page.accessible,
    luggageCount: page.bags,
  }
}

function emptySlice(soloRideMin: number, soloFare: number): OfferSlice {
  return {
    walkMin: 0,
    rideMin: soloRideMin,
    fare: soloFare,
    soloFare,
    soloRideMin,
    accessible: true,
    luggageOk: true,
  }
}

function prepareRider(seed: MatchSeed, index: number, atMs: number): MatchRider {
  const routePage = seed.routePage
  const soloRideMin = routePage.soloDurationMin
  const soloFare = soloFareFromPage(routePage, atMs)
  const blank = emptySlice(soloRideMin, soloFare)
  return {
    username: seed.username,
    riderId: letterAt(index),
    routePage,
    demand: seed.demand,
    structured: parseDemand(seed.demand),
    v1: blank,
    v2: blank,
    scoreV1: 0,
    scoreV2: 0,
    pitch: null,
    pitchHeld: false,
    theater: [],
    kicked: false,
    outcome: 'solo',
    finalWalkMin: 0,
    finalRideMin: soloRideMin,
    finalFare: soloFare,
  }
}

function shareInputsOf(riders: MatchRider[]) {
  return riders.map((rider) => ({
    riderId: rider.riderId,
    pickup: rider.routePage.pickup,
    dropoff: rider.routePage.dropoff,
    originCircle: rider.routePage.originCircle,
    destCircle: rider.routePage.destCircle,
    maxWalkMin: rider.routePage.maxWalkMin,
  }))
}

function sharePlanOf(riders: MatchRider[]): ShareRoutePlan | null {
  const plan = planShareRoute(shareInputsOf(riders))
  if (!plan) return null
  if (riders.some((rider) => plan.byRider[rider.riderId] == null)) return null
  return plan
}

function toJoin(rider: MatchRider): MatchJoinBody {
  return {
    username: rider.username,
    demand: rider.demand,
    routePage: rider.routePage,
  }
}

// 協商前先排除放不進車或 v1 就撞牆的人：
// 1. 車子：照加入順序先到先上車，輪椅位、座位、行李放不下的人改自己搭（vehicle.ts）
// 2. 牆：v1 就撞牆的人（例如共乘路線讓他坐太久）改自己搭
// 剩下的人重新規劃路線與 v1，直到沒有人撞牆。剩不到 2 人時回 null。
function fitV1(
  prepared: MatchRider[],
  atMs: number,
): { plan: ShareRoutePlan; v1: MatchRider[]; dropped: MatchRider[] } | null {
  const fit = fitVehicle(prepared, needOf)
  let active = fit.kept
  const dropped: MatchRider[] = fit.dropped.map((rider) => ({ ...toSolo(rider), kicked: true }))
  for (let pass = 0; pass < prepared.length; pass += 1) {
    if (active.length < 2) return null
    const plan = sharePlanOf(active)
    if (!plan) return null
    const v1 = assignV1(active, plan, atMs)
    const bad = v1.filter((rider) => hitsWall(rider.v1, wallsOf(rider.routePage)))
    if (bad.length === 0) return { plan, v1, dropped }
    const badIds = new Set(bad.map((rider) => rider.riderId))
    for (const rider of active) {
      if (badIds.has(rider.riderId)) dropped.push({ ...toSolo(rider), kicked: true })
    }
    active = active.filter((rider) => !badIds.has(rider.riderId))
  }
  return null
}

// v1：一台車跑一趟的跳表，照獨乘價比例分。乘車時間照共乘路線上此人上車到下車的時間。
function assignV1(riders: MatchRider[], plan: ShareRoutePlan, atMs: number): MatchRider[] {
  const trip = sharedTrip(riders, plan, atMs)
  const vehicle = vehicleFor(riders.map(needOf))
  const solos = riders.map((rider) => rider.v1.soloFare)
  const fares = splitBySolo(solos, trip.meter)
  return riders.map((rider, index) => {
    const walkMin = plan.byRider[rider.riderId]?.walkMin
    if (walkMin == null) {
      return rider
    }
    const rideMin = trip.rideMinByRider[rider.riderId] ?? rider.v1.soloRideMin
    return {
      ...rider,
      v1: {
        ...rider.v1,
        walkMin,
        rideMin,
        fare: fares[index] ?? rider.v1.soloFare,
        // 車子依全團需求選（fitV1 已確定放得下）。
        accessible: (vehicle?.wheelchairs ?? 0) > 0,
        luggageOk: vehicle != null,
      },
      pitch: pitchFromDemand(rider.demand),
    }
  })
}

// 「我最在意」對應的路線改法（見 v2Plan.ts）與車資方向：
// 少走路 → 到門口接（多付）；便宜 → 走到別人的站（少付）；少繞路 → 請途中的人走到別人的站（多付）；
// 準時 → 到門口接或請途中的人合併站，選讓此人「走路＋坐車」最少的那個（多付）。
function planPitchOf(pitch: Pitch): { kinds: PlanPitch[]; fareSign: 1 | -1 } {
  switch (pitch.axis) {
    case 'walk':
      return { kinds: ['door'], fareSign: 1 }
    case 'fare':
      return { kinds: ['merge'], fareSign: -1 }
    case 'ride':
      return { kinds: ['clear'], fareSign: 1 }
    case 'ontime':
      return { kinds: ['door', 'clear'], fareSign: 1 }
    default: {
      const _exhaustive: never = pitch.axis
      return _exhaustive
    }
  }
}

// 幾種改法裡，選讓此人「走路＋坐車」最少、而且比原本少的那個。都沒有變少時回 null。
function bestPlanPitch(
  riders: MatchRider[],
  plan: ShareRoutePlan,
  inputs: ReturnType<typeof shareInputsOf>,
  owner: RiderId,
  kinds: PlanPitch[],
  atMs: number,
): PitchResult | null {
  const costOf = (candidate: ShareRoutePlan) =>
    (candidate.byRider[owner]?.walkMin ?? 0) + (sharedTrip(riders, candidate, atMs).rideMinByRider[owner] ?? 0)
  const results = kinds.map((kind) => applyPlanPitch(plan, inputs, owner, kind)).filter((result) => result.changed)
  if (kinds.length === 1) return results[0] ?? null
  const before = costOf(plan)
  let best: PitchResult | null = null
  let bestCost = before
  for (const result of results) {
    const cost = costOf(result.plan)
    if (cost < bestCost) {
      best = result
      bestCost = cost
    }
  }
  return best
}

type V2Draft = {
  plan: ShareRoutePlan
  slices: OfferSlice[]
  // 每個 pitch 有沒有真的改到路線。
  changed: boolean[]
}

// 依目前沒被擋下的 pitch，照加入順序一個一個改路線，再用新路線重算一趟車。
// 車資：新的一趟跳表照獨乘價比例分，再加上 pitch 的車資移轉（總和為 0）：
// 提出要求的人 ±fareNudgeOf(v1 車資)；對方是幫忙多走路的人（準時／少繞路），否則是其他所有人，照 v1 車資比例分。
function draftV2(riders: MatchRider[], v1Plan: ShareRoutePlan, held: boolean[], atMs: number): V2Draft {
  const inputs = shareInputsOf(riders)
  let plan = v1Plan
  const changed = riders.map(() => false)
  const transfers = riders.map(() => 0)
  riders.forEach((rider, index) => {
    if (held[index] || !rider.pitch) return
    const { kinds, fareSign } = planPitchOf(rider.pitch)
    const result = bestPlanPitch(riders, plan, inputs, rider.riderId, kinds, atMs)
    if (!result) return
    plan = result.plan
    changed[index] = true
    const nudge = fareNudgeOf(rider.v1.fare)
    transfers[index] = (transfers[index] ?? 0) + fareSign * nudge
    const others = riders
      .map((other, otherIndex) => ({ other, otherIndex }))
      .filter(({ other, otherIndex }) =>
        otherIndex !== index && (result.helpers.length === 0 || result.helpers.includes(other.riderId)),
      )
    const shares = splitByWeight(
      -fareSign * nudge,
      others.map(({ other }) => other.v1.fare),
    )
    others.forEach(({ otherIndex }, k) => {
      transfers[otherIndex] = (transfers[otherIndex] ?? 0) + (shares[k] ?? 0)
    })
  })
  if (!changed.some(Boolean)) return { plan: v1Plan, slices: riders.map((rider) => ({ ...rider.v1 })), changed }
  plan = tidyLoneStops(plan, inputs)
  const trip = sharedTrip(riders, plan, atMs)
  const fares = splitBySolo(
    riders.map((rider) => rider.v1.soloFare),
    trip.meter,
  )
  const slices = riders.map((rider, index) => ({
    ...rider.v1,
    walkMin: plan.byRider[rider.riderId]?.walkMin ?? rider.v1.walkMin,
    rideMin: trip.rideMinByRider[rider.riderId] ?? rider.v1.rideMin,
    fare: (fares[index] ?? rider.v1.fare) + (transfers[index] ?? 0),
  }))
  return { plan, slices, changed }
}

// v2 不可讓任何人撞牆。
// 先套用全部 pitch。有人撞牆時，仲裁不採用一份 pitch，然後重算。
// 撞牆的人自己的 pitch 有改到路線時先不採用它；否則不採用最後一份有改到路線的 pitch。
// 全部不採用時 v2 等於 v1。
function assignV2(
  riders: MatchRider[],
  v1Plan: ShareRoutePlan,
  atMs: number,
): { riders: MatchRider[]; plan: ShareRoutePlan } {
  const held = riders.map(() => false)
  let draft = draftV2(riders, v1Plan, held, atMs)
  for (let pass = 0; pass <= riders.length; pass += 1) {
    const bad = draft.slices.findIndex((slice, index) => hitsWall(slice, wallsOf(riders[index]!.routePage)))
    if (bad === -1) break
    const target = draft.changed[bad] ? bad : draft.changed.lastIndexOf(true)
    if (target === -1) {
      draft = { plan: v1Plan, slices: riders.map((rider) => ({ ...rider.v1 })), changed: riders.map(() => false) }
      break
    }
    held[target] = true
    draft = draftV2(riders, v1Plan, held, atMs)
  }
  return {
    plan: draft.plan,
    riders: riders.map((rider, index) => ({
      ...rider,
      v2: draft.slices[index] ?? rider.v1,
      pitchHeld: held[index] ?? false,
      pitchUnused: rider.pitch != null && !held[index] && !draft.changed[index],
    })),
  }
}

// 依 weight 比例把 amount 分成整數。總和一定等於 amount。
// 四捨五入後剩下的差額，給捨入誤差最大的人（最大餘數法）。
export function splitByWeight(amount: number, weights: number[]): number[] {
  const weightSum = weights.reduce((acc, weight) => acc + weight, 0)
  if (amount === 0 || weights.length === 0) return weights.map(() => 0)
  const exact = weights.map((weight) =>
    weightSum > 0 ? (amount * weight) / weightSum : amount / weights.length,
  )
  const shares = exact.map((value) => Math.round(value))
  let left = amount - shares.reduce((acc, share) => acc + share, 0)
  const step = Math.sign(left)
  while (left !== 0) {
    let pick = 0
    let best = -Infinity
    exact.forEach((value, index) => {
      const gap = (value - (shares[index] ?? 0)) * step
      if (gap > best) {
        best = gap
        pick = index
      }
    })
    shares[pick] = (shares[pick] ?? 0) + step
    left -= step
  }
  return shares
}

function scoreBothVersions(riders: MatchRider[]): MatchRider[] {
  return riders.map((rider) => {
    const walls = wallsOf(rider.routePage)
    return {
      ...rider,
      scoreV1: scoreOffer(rider.v1, walls, rider.structured.priority ?? null),
      scoreV2: scoreOffer(rider.v2, walls, rider.structured.priority ?? null),
    }
  })
}

function applyAdopted(rider: MatchRider, adopted: 'v1' | 'v2'): MatchRider {
  const offer = adopted === 'v2' ? rider.v2 : rider.v1
  return {
    ...rider,
    kicked: false,
    outcome: 'share',
    finalWalkMin: offer.walkMin,
    finalRideMin: offer.rideMin,
    finalFare: offer.fare,
  }
}

// 牆踢後靜默重算：踢掉撞牆的人，剩下的人照新的一趟車重算，再檢查一次牆。
function silentRecompute(
  riders: MatchRider[],
  initialPlan: ShareRoutePlan,
  atMs: number,
  initialTrip: TripSummary,
): { riders: MatchRider[]; sharePlan: ShareRoutePlan | null; trip: TripSummary | null } {
  let current = riders
  let sharePlan: ShareRoutePlan | null = initialPlan
  let trip: TripSummary | null = initialTrip
  for (let pass = 0; pass < 4; pass += 1) {
    const marked = current.map((rider) => {
      if (rider.kicked) return rider
      const offer: OfferSlice = {
        ...rider.v1,
        walkMin: rider.finalWalkMin,
        rideMin: rider.finalRideMin,
        fare: rider.finalFare,
      }
      if (!hitsWall(offer, wallsOf(rider.routePage))) return rider
      return { ...toSolo(rider), kicked: true }
    })
    const remaining = marked.filter((rider) => !rider.kicked)
    if (remaining.length < 2) return { riders: marked, sharePlan: null, trip: null }
    const before = current.filter((rider) => rider.kicked).length
    const after = marked.filter((rider) => rider.kicked).length
    if (after === before) return { riders: marked, sharePlan, trip }
    const nextPlan = sharePlanOf(remaining)
    if (!nextPlan) {
      return { riders: marked.map((rider) => ({ ...toSolo(rider), kicked: true })), sharePlan: null, trip: null }
    }
    sharePlan = nextPlan
    const resplit = resplitShare(marked, remaining, nextPlan, atMs)
    current = resplit.riders
    trip = resplit.trip
  }
  return { riders: current, sharePlan, trip }
}

function toSolo(rider: MatchRider): MatchRider {
  return {
    ...rider,
    outcome: 'solo',
    finalWalkMin: 0,
    finalRideMin: rider.v1.soloRideMin,
    finalFare: rider.v1.soloFare,
  }
}

function withTheater(rider: MatchRider): MatchRider {
  return {
    ...rider,
    theater: buildTheater({
      username: rider.username,
      pitch: rider.pitch,
      pitchUnused: rider.pitchUnused ?? false,
      outcome: rider.outcome,
      finalWalkMin: rider.finalWalkMin,
      finalRideMin: rider.finalRideMin,
      finalFare: rider.finalFare,
    }),
  }
}
