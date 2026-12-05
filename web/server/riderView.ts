import { blankDemand } from '../src/data.ts'
import { projectOntoSegment } from '../src/engine/corridor.ts'
import { letterAt, normalizeUsername, type MatchRecord, type MatchRider, type OfferSlice, type Username } from '../src/engine/match.ts'
import { parseDemand } from '../src/engine/parse.ts'
import type { MatchJoinBody, RoutePageSnapshot } from '../src/engine/routePage.ts'
import type { ShareRoutePlan } from '../src/engine/shareRoute.ts'
import type { LatLng, Place, RiderId } from '../src/types.ts'

// 送給乘客的團：自己的資料完整，其他人的私人資料拿掉。
// 其他人只留下畫地圖需要的東西：團內代號、結果（共乘或獨乘）、走廊上的上下車點。
// 拿掉：帳號名稱、門口位置（等於住址）、需求與備註、車資、分數、pitch、代理人對話。
// 整趟共乘的總車資也拿掉（總額減掉自己的車資就是別人付的錢）；車種、距離、時間保留。
export function riderView(record: MatchRecord, username: string): MatchRecord {
  const me = normalizeUsername(username)
  return {
    ...record,
    joins: record.joins.map((join, index) =>
      sameUser(join.username, me) ? join : hiddenJoin(join, letterAt(index)),
    ),
    riders: record.riders.map((rider) =>
      sameUser(rider.username, me) ? rider : hiddenRider(rider, record.sharePlan),
    ),
    trip: record.trip
      ? {
          ...record.trip,
          meter: 0,
          // 只留自己的上車時間。
          boardMinByRider: ownBoardMin(record, me),
        }
      : null,
  }
}

// 其他人的帳號名稱換成團內代號。
export function peerName(riderId: RiderId): string {
  return `peer-${riderId}`
}

function sameUser(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase()
}

const HIDDEN_PLACE: Place = { id: 'hidden', name: '', address: '', lat: 0, lng: 0 }

function hiddenPage(page: RoutePageSnapshot, pickup: Place, dropoff: Place): RoutePageSnapshot {
  return {
    ...page,
    pickup,
    dropoff,
    soloDurationMin: 0,
    soloDistanceKm: 0,
    extraTimeMin: 0,
    sharedCapMin: 0,
    maxWalkMin: 0,
    bags: 0,
    accessible: false,
    extraPay: false,
    notes: '',
    originCircle: { lat: pickup.lat, lng: pickup.lng, radiusKm: 0 },
    destCircle: { lat: dropoff.lat, lng: dropoff.lng, radiusKm: 0 },
  }
}

function hiddenJoin(join: MatchJoinBody, letter: RiderId): MatchJoinBody {
  return {
    username: peerName(letter),
    demand: blankDemand(),
    routePage: hiddenPage(join.routePage, HIDDEN_PLACE, HIDDEN_PLACE),
  }
}

function hiddenSlice(slice: OfferSlice): OfferSlice {
  return { ...slice, walkMin: 0, rideMin: 0, fare: 0, soloFare: 0, soloRideMin: 0 }
}

// 門口換成「門口投影到走廊直線上的點」。
// 地圖用門口在走廊上的位置排上下車順序；投影點的位置跟門口完全一樣，但看不到門口本身。
function doorOnSpine(door: LatLng, plan: ShareRoutePlan | null, id: string): Place {
  if (!plan) return HIDDEN_PLACE
  const { tLine } = projectOntoSegment(door, plan.spineA, plan.spineB)
  return {
    id,
    name: '',
    address: '',
    lat: plan.spineA.lat + (plan.spineB.lat - plan.spineA.lat) * tLine,
    lng: plan.spineA.lng + (plan.spineB.lng - plan.spineA.lng) * tLine,
  }
}

function hiddenRider(rider: MatchRider, plan: ShareRoutePlan | null): MatchRider {
  const pickup = doorOnSpine(rider.routePage.pickup, plan, `board-${rider.riderId}`)
  const dropoff = doorOnSpine(rider.routePage.dropoff, plan, `alight-${rider.riderId}`)
  const demand = blankDemand()
  return {
    ...rider,
    username: peerName(rider.riderId),
    routePage: hiddenPage(rider.routePage, pickup, dropoff),
    demand,
    structured: parseDemand(demand),
    v1: hiddenSlice(rider.v1),
    v2: hiddenSlice(rider.v2),
    scoreV1: 0,
    scoreV2: 0,
    pitch: null,
    pitchHeld: false,
    theater: [],
    finalWalkMin: 0,
    finalRideMin: 0,
    finalFare: 0,
  }
}

function ownBoardMin(record: MatchRecord, me: Username): Partial<Record<RiderId, number>> {
  const mine = record.riders.find((rider) => sameUser(rider.username, me))
  const minutes = mine ? record.trip?.boardMinByRider[mine.riderId] : undefined
  return mine && minutes != null ? { [mine.riderId]: minutes } : {}
}
