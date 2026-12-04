import type { DemoUsername, RiderDemand, RiderId, StructuredDemand, Username } from '../types.ts'
import type { HoldMode } from './hold.ts'
import { parseDemand } from './parse.ts'
import type { MatchJoinBody, RoutePageSnapshot } from './routePage.ts'
import { planShareRoute, type ShareRoutePlan } from './shareRoute.ts'
import { delaySecFromTrip, hsinchuMeter } from './taxiTariff.ts'
import { buildTheater } from './theater.ts'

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
export const USERNAMES: DemoUsername[] = ['Yu', 'Chiang', 'Lin', 'Yang']

// demo 帳號對應 data.ts 的人設。不是團內代號：團內代號依加入順序決定，見 RIDER_LETTERS。
export const USERNAME_TO_RIDER: Record<DemoUsername, RiderId> = {
  Yu: 'A',
  Lin: 'B',
  Chiang: 'C',
  Yang: 'D',
}

const FARE_NUDGE = 8
const WALK_GIVE_MIN = 2
const SHARE_METER_RATIO = 0.72
const V1_RIDE_EXTRA_CAP = 4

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
      return 'Chiang'
    case 'D':
      return 'Yang'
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

export function scoreOffer(offer: OfferSlice, walls: WallInput): number {
  if (hitsWall(offer, walls)) return 0
  const money = unitRatio(offer.soloFare - offer.fare, offer.soloFare)
  const timeSlack = unitRatio(
    offer.soloRideMin + walls.maxDetourMin - offer.rideMin,
    walls.maxDetourMin,
  )
  const walkSlack = unitRatio(walls.maxWalkMin - offer.walkMin, walls.maxWalkMin)
  return (money + timeSlack + walkSlack) / 3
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
    case 'comfort':
      return { axis: 'walk', give: 'fare', note: 'Keep the walk short. Fare can move.' }
    case 'direct':
      return { axis: 'ride', give: 'fare', note: 'Keep the ride short. Fare can move.' }
    default: {
      const _exhaustive: never = priority
      return _exhaustive
    }
  }
}

export function runMatch(seeds: MatchSeed[]): MatchRecord {
  const prepared = seeds.map((seed, index) => prepareRider(seed, index))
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
    }
  }

  const plan = sharePlanOf(prepared)
  if (!plan) {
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
    }
  }

  const scored = scoreBothVersions(assignV2(assignV1(prepared, plan)))
  const adopted = adoptVersion(
    scored.map((rider) => rider.scoreV1),
    scored.map((rider) => rider.scoreV2),
  )
  const opened = scored.map((rider) => applyAdopted(rider, adopted))
  const recomputed = silentRecompute(opened, plan)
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
    }
  }
  return {
    id: 'current',
    status: 'settled',
    adopted,
    joins,
    riders: recomputed.riders.map((rider) => withTheater(rider)),
    sharePlan: recomputed.sharePlan,
    lastJoinAt: null,
    openedAt: null,
    holdMode: 'real',
  }
}

// 有人在成團後、叫車前取消：把他拿掉，剩下的人重算。
// 重算跟牆踢後一樣：新的走廊計畫、依獨乘價比例分新的總額、再檢查一次牆。
// 剩不到 2 人共乘時，全團改成各自獨乘。
export function removeRider(record: MatchRecord, username: Username): MatchRecord {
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
  })
  const sharing = others.filter((rider) => rider.outcome === 'share' && !rider.kicked)
  if (sharing.length < 2) return allSolo()
  const plan = sharePlanOf(sharing)
  if (!plan) return allSolo()

  const solos = sharing.map((rider) => rider.v1.soloFare)
  const totalMeter = Math.round(SHARE_METER_RATIO * solos.reduce((acc, fare) => acc + fare, 0))
  const fares = splitBySolo(solos, totalMeter)
  const resplit = others.map((rider) => {
    const index = sharing.indexOf(rider)
    if (index === -1) return rider
    return {
      ...rider,
      outcome: 'share' as const,
      finalWalkMin: plan.byRider[rider.riderId]?.walkMin ?? rider.finalWalkMin,
      finalFare: fares[index] ?? rider.finalFare,
    }
  })
  const recomputed = silentRecompute(resplit, plan)
  if (recomputed.riders.filter((rider) => !rider.kicked).length < 2) return allSolo()
  return {
    ...record,
    joins,
    riders: recomputed.riders.map((rider) => withTheater(rider)),
    sharePlan: recomputed.sharePlan,
  }
}

function unitRatio(numer: number, denom: number): number {
  if (denom <= 0) return numer >= 0 ? 1 : 0
  return Math.min(1, Math.max(0, numer / denom))
}

function soloFareFromPage(page: RoutePageSnapshot): number {
  return hsinchuMeter({
    distanceKm: page.soloDistanceKm,
    delaySec: delaySecFromTrip(page.soloDistanceKm, page.soloDurationMin),
    night: false,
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

function prepareRider(seed: MatchSeed, index: number): MatchRider {
  const routePage = seed.routePage
  const soloRideMin = routePage.soloDurationMin
  const soloFare = soloFareFromPage(routePage)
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

function assignV1(riders: MatchRider[], plan: ShareRoutePlan): MatchRider[] {
  const solos = riders.map((rider) => rider.v1.soloFare)
  const totalMeter = Math.round(SHARE_METER_RATIO * solos.reduce((acc, fare) => acc + fare, 0))
  const fares = splitBySolo(solos, totalMeter)
  return riders.map((rider, index) => {
    const walkMin = plan.byRider[rider.riderId]?.walkMin
    if (walkMin == null) {
      return rider
    }
    const rideMin = rider.v1.soloRideMin + Math.min(V1_RIDE_EXTRA_CAP, rider.routePage.extraTimeMin)
    return {
      ...rider,
      v1: {
        ...rider.v1,
        walkMin,
        rideMin,
        fare: fares[index] ?? rider.v1.soloFare,
        accessible: true,
        luggageOk: true,
      },
      pitch: pitchFromDemand(rider.demand),
    }
  })
}

function assignV2(riders: MatchRider[]): MatchRider[] {
  const { slices, held } = v2WithinWalls(
    riders.map((rider) => rider.v1),
    riders.map((rider) => rider.pitch),
    riders.map((rider) => wallsOf(rider.routePage)),
  )
  return riders.map((rider, index) => ({
    ...rider,
    v2: slices[index] ?? rider.v1,
    pitchHeld: held[index] ?? true,
  }))
}

// v2 不可讓任何人撞牆。
// 先套用全部 pitch。有人撞牆時，仲裁不採用一份 pitch，然後重算。
// 撞牆的人自己的 pitch 先不採用。他沒有 pitch 或 pitch 已不採用時，不採用另一份會動車資的 pitch。
// 全部不採用時 v2 等於 v1。
export function v2WithinWalls(
  v1: OfferSlice[],
  pitches: (Pitch | null)[],
  walls: WallInput[],
): { slices: OfferSlice[]; held: boolean[] } {
  const totalMeter = v1.reduce((acc, slice) => acc + slice.fare, 0)
  const held = v1.map(() => false)
  for (let pass = 0; pass <= v1.length; pass += 1) {
    const slices = draftV2(v1, pitches, held, totalMeter)
    const bad = slices.findIndex((slice, index) => {
      const wall = walls[index]
      return wall != null && hitsWall(slice, wall)
    })
    if (bad === -1) return { slices, held }
    const ownPitchActive = pitches[bad] != null && !held[bad]
    const target = ownPitchActive ? bad : firstFareMover(pitches, held)
    if (target === -1) break
    held[target] = true
  }
  return { slices: v1.map((slice) => ({ ...slice })), held: pitches.map((pitch) => pitch != null) }
}

function draftV2(v1: OfferSlice[], pitches: (Pitch | null)[], held: boolean[], totalMeter: number): OfferSlice[] {
  const slices = v1.map((slice, index) => {
    const pitch = pitches[index]
    if (held[index] || !pitch) return { ...slice }
    return applyPitch(slice, pitch)
  })
  // 車資總和必須等於 totalMeter。差額依 v1 車資比例分給全部乘客，不只給最後一人。
  const diff = totalMeter - slices.reduce((acc, slice) => acc + slice.fare, 0)
  const shares = splitByWeight(diff, v1.map((slice) => slice.fare))
  return slices.map((slice, index) => ({ ...slice, fare: slice.fare + (shares[index] ?? 0) }))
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

function firstFareMover(pitches: (Pitch | null)[], held: boolean[]): number {
  return pitches.findIndex(
    (pitch, index) => pitch != null && !held[index] && (pitch.axis === 'fare' || pitch.give === 'fare'),
  )
}

function applyPitch(slice: OfferSlice, pitch: Pitch): OfferSlice {
  return applyGive(nudgeAxis(slice, pitch.axis), pitch.give)
}

function nudgeAxis(slice: OfferSlice, axis: SurplusAxis): OfferSlice {
  switch (axis) {
    case 'fare':
      return { ...slice, fare: Math.max(0, slice.fare - FARE_NUDGE) }
    case 'walk':
      return { ...slice, walkMin: Math.max(0, slice.walkMin - 1) }
    case 'ride':
    case 'ontime':
      return { ...slice, rideMin: Math.max(1, slice.rideMin - 1) }
    default: {
      const _exhaustive: never = axis
      return _exhaustive
    }
  }
}

function applyGive(slice: OfferSlice, give: SurplusAxis): OfferSlice {
  switch (give) {
    case 'fare':
      return { ...slice, fare: slice.fare + FARE_NUDGE }
    case 'walk':
      return { ...slice, walkMin: slice.walkMin + WALK_GIVE_MIN }
    case 'ride':
    case 'ontime':
      return { ...slice, rideMin: slice.rideMin + 1 }
    default: {
      const _exhaustive: never = give
      return _exhaustive
    }
  }
}

function scoreBothVersions(riders: MatchRider[]): MatchRider[] {
  return riders.map((rider) => {
    const walls = wallsOf(rider.routePage)
    return {
      ...rider,
      scoreV1: scoreOffer(rider.v1, walls),
      scoreV2: scoreOffer(rider.v2, walls),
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

function silentRecompute(
  riders: MatchRider[],
  initialPlan: ShareRoutePlan,
): { riders: MatchRider[]; sharePlan: ShareRoutePlan | null } {
  let current = riders
  let sharePlan: ShareRoutePlan | null = initialPlan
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
    if (remaining.length < 2) return { riders: marked, sharePlan: null }
    const before = current.filter((rider) => rider.kicked).length
    const after = marked.filter((rider) => rider.kicked).length
    if (after === before) return { riders: marked, sharePlan }
    const nextPlan = sharePlanOf(remaining)
    if (!nextPlan) {
      return { riders: marked.map((rider) => ({ ...toSolo(rider), kicked: true })), sharePlan: null }
    }
    sharePlan = nextPlan
    const solos = remaining.map((rider) => rider.v1.soloFare)
    const totalMeter = Math.round(SHARE_METER_RATIO * solos.reduce((acc, fare) => acc + fare, 0))
    const fares = splitBySolo(solos, totalMeter)
    let cursor = 0
    current = marked.map((rider) => {
      if (rider.kicked) return rider
      const fare = fares[cursor] ?? rider.finalFare
      const walkMin = nextPlan.byRider[rider.riderId]?.walkMin ?? rider.finalWalkMin
      cursor += 1
      return { ...rider, outcome: 'share', finalWalkMin: walkMin, finalFare: fare }
    })
  }
  return { riders: current, sharePlan }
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
      outcome: rider.outcome,
      finalWalkMin: rider.finalWalkMin,
      finalRideMin: rider.finalRideMin,
      finalFare: rider.finalFare,
    }),
  }
}
