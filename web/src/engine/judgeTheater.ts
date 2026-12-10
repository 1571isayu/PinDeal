import { projectOntoSegment } from './corridor.ts'
import { parseDemand } from './parse.ts'
import { formatWait, holdRemainingMs, holdStateOf } from './hold.ts'
import { letterAt, majorityNeeded, type MatchRecord, type MatchRider, type SurplusAxis } from './match.ts'
import { boardOrdersOf, type ShareRoutePlan } from './shareRoute.ts'
import { vehicleName } from './vehicle.ts'
import { pick, type Lang } from '../lang.ts'

export const JUDGE_POLL_MS = 2000

export type JudgeLetter = 'A' | 'B' | 'C' | 'D'

export type JudgeDayBlock = {
  kind: 'day'
  text: string
}

export type JudgeSysBlock = {
  kind: 'sys'
  text: string
}

export type JudgeMindBlock = {
  kind: 'mind'
  title: string
  lines: string[]
}

export type JudgePitchBlock = {
  kind: 'pitch'
  letter: JudgeLetter
  label: string
  lines: string[]
}

export type JudgeScoreBlock = {
  kind: 'score'
  letter: JudgeLetter
  label: string
  lines: string[]
}

export type JudgeBlock = JudgeDayBlock | JudgeSysBlock | JudgeMindBlock | JudgePitchBlock | JudgeScoreBlock

// 把團檔譯成評審房間區塊。對白不是成交來源。
export function judgeThread(record: MatchRecord, nowMs = Date.now(), lang: Lang = 'en'): JudgeBlock[] {
  switch (record.status) {
    case 'collecting':
      return collectingThread(record, nowMs, lang)
    case 'settled':
      return settledThread(record, lang)
    case 'solo':
      return soloThread(record, lang)
    default: {
      const _exhaustive: never = record.status
      return _exhaustive
    }
  }
}

function collectingThread(record: MatchRecord, nowMs: number, lang: Lang): JudgeBlock[] {
  const t = (en: string, zh: string) => pick(lang, en, zh)
  // 等待中的人依加入順序標 A–D，跟成交後的團內代號一致。
  const letters = record.joins.map((_, index) => letterAt(index))
  const room = letters.length === 0 ? '' : t(` In the room: ${agentList(letters, lang)}.`, `房間裡：${agentList(letters, lang)}。`)
  const wait = formatWait(Math.ceil(holdRemainingMs(holdStateOf(record), nowMs) / 1000))
  return [
    {
      kind: 'day',
      text: t(
        `Today · waiting · ${countCopy(letters.length, lang)}${letterTail(letters, lang)}`,
        `今天 · 等待中 · ${countCopy(letters.length, lang)}${letterTail(letters, lang)}`,
      ),
    },
    {
      kind: 'sys',
      text: t(`Waiting for nearby riders.${room} Hold ${wait}.`, `正在等附近的乘客。${room}還要等 ${wait}。`),
    },
  ]
}

function settledThread(record: MatchRecord, lang: Lang): JudgeBlock[] {
  const t = (en: string, zh: string) => pick(lang, en, zh)
  const ordered = theaterRiderOrder(record)
  const shareLetters = boardLetters(record)
  const yes = record.riders.filter((rider) => rider.scoreV2 > rider.scoreV1).length
  const need = majorityNeeded(record.riders.length)
  const soloSum = record.riders.reduce((acc, rider) => acc + rider.v1.soloFare, 0)
  const meter = record.trip?.meter ?? soloSum
  const vehicle = record.trip?.vehicle ?? 'standard'
  const km = record.trip?.distanceKm.toFixed(1) ?? '0'
  const min = Math.round(record.trip?.durationMin ?? 0)
  const tripCopy = record.trip
    ? t(`${vehicleName(vehicle, 'en').replace('wheelchair ', '')}, ${km} km, ${min} min`, `${vehicleName(vehicle, 'zh')}，${km} km，${min} 分鐘`)
    : t('no shared trip', '沒有共乘')
  const kicked = record.riders.filter((rider) => rider.kicked)
  const n = record.riders.length
  const soloList = ordered.map((rider) => `${rider.riderId} NT$${rider.v1.soloFare}`).join(' · ')
  const adoptedList = ordered.map((rider) => `${rider.riderId} NT$${rider.v2.fare}`).join(' · ')
  const deltas = ordered
    .map((rider) => sliceDeltaCopy(rider, lang))
    .filter((part) => part.length > 0)
    .join(t('. ', '。'))
  const orders = record.sharePlan ? boardOrdersOf(record.sharePlan, shareLetters) : {}
  const boardOrder = shareLetters.map((letter, index) => `${letter} ${orders[letter] ?? index + 1}`).join(' · ')
  return [
    {
      kind: 'day',
      text: t(
        `Today · ${countCopy(n, lang)} · doors spaced · ride slices overlap in part`,
        `今天 · ${countCopy(n, lang)} · 門口分散 · 乘車路段部分重疊`,
      ),
    },
    {
      kind: 'sys',
      text: t(
        'Structured packs arrived. Pickup circles meet. Dropoff circles meet.',
        '收到每個人的條件。上車步行圈有交集，下車步行圈有交集。',
      ),
    },
    {
      kind: 'mind',
      title: t('Arbiter mind · v1', '仲裁者 · v1'),
      lines: [
        t('Corridor first. Each agent snaps inside its own Max walk.', '先找共乘走廊。每個人的上下車點都在自己的步行範圍內。'),
        t(`Solo meter: ${soloList}.`, `自己搭的跳表：${soloList}。`),
        t(
          `One shared ride: ${tripCopy}. Meter NT$${meter} (solo sum NT$${soloSum}). Split by solo ratio.`,
          `一台車跑一趟：${tripCopy}。跳表 NT$${meter}（自己搭合計 NT$${soloSum}），照自己搭的車資比例分。`,
        ),
        t('v1 on the table. Waiting for one surplus pitch each.', 'v1 提出了。等每位代理人各提一個要求。'),
      ],
    },
    ...ordered.map((rider) => pitchBlock(rider, lang)),
    {
      kind: 'mind',
      title: t('Arbiter mind · v2', '仲裁者 · v2'),
      lines: [
        t(
          `${countWord(ordered.length)} pitches in. Move surplus on each axis, take each give.`,
          `收到 ${ordered.length} 個要求。照每個人爭取與讓出的項目調整。`,
        ),
        heldCopy(ordered, lang),
        deltas ? `${deltas}${t('.', '。')}` : t('No change.', '沒有變動。'),
        t(
          `Gap after pitches is split by v1 fare share so the meter stays NT$${meter}.`,
          `調整後的差額照 v1 車資比例分回每個人，總額維持 NT$${meter}。`,
        ),
        t(`Adopted fares: ${adoptedList}.`, `v2 車資：${adoptedList}。`),
      ],
    },
    ...ordered.map((rider) => scoreBlock(rider, lang)),
    {
      kind: 'mind',
      title: t('Arbiter mind · close', '仲裁者 · 結論'),
      lines: [
        t(
          `Yes votes ${yes} / ${n}. Majority for ${n} riders is ${need}. Adopt ${record.adopted}.`,
          `贊成 ${yes} / ${n}。${n} 人要 ${need} 票才過半。採用 ${record.adopted}。`,
        ),
        t(
          `${kickCopy(kicked, lang)} Board order ${boardOrder}. Ride slices overlap only in part.`,
          `${kickCopy(kicked, lang)}上車順序 ${boardOrder}。乘車路段只有部分重疊。`,
        ),
      ],
    },
  ]
}

function soloThread(record: MatchRecord, lang: Lang): JudgeBlock[] {
  const t = (en: string, zh: string) => pick(lang, en, zh)
  const ordered = [...record.riders].sort((left, right) => left.riderId.localeCompare(right.riderId))
  const letters = ordered.map((rider) => rider.riderId)
  return [
    {
      kind: 'day',
      text: t(
        `Today · share failed · ${countCopy(ordered.length, lang)}${letterTail(letters, lang)}`,
        `今天 · 共乘不成立 · ${countCopy(ordered.length, lang)}${letterTail(letters, lang)}`,
      ),
    },
    {
      kind: 'sys',
      text: t('Shared taxi failed. Each rider takes a solo taxi.', '共乘不成立，每個人各自搭車。'),
    },
    ...ordered.map((rider) => ({
      kind: 'score' as const,
      letter: rider.riderId,
      label: t(`Agent ${rider.riderId} · score`, `代理人 ${rider.riderId} · 評分`),
      lines: [t('Share failed.', '共乘不成立。'), t(`Your fare is NT$${rider.finalFare}.`, `你的車資是 NT$${rider.finalFare}。`)],
    })),
  ]
}

function pitchBlock(rider: MatchRider, lang: Lang): JudgePitchBlock {
  const t = (en: string, zh: string) => pick(lang, en, zh)
  const priority = parseDemand(rider.demand).priority
  return {
    kind: 'pitch',
    letter: rider.riderId,
    label: rider.pitch
      ? t(
          `Agent ${rider.riderId} · ${priority ?? 'notes'} → pitch`,
          `代理人 ${rider.riderId} · ${priorityZh(priority)} → 提出要求`,
        )
      : t(`Agent ${rider.riderId} · no request`, `代理人 ${rider.riderId} · 沒有要求`),
    lines: [
      rider.pitch
        ? t(
            `Push ${pushPhrase(rider.pitch.axis)}. Give ${givePhrase(rider.pitch.give)}.`,
            `爭取${axisZh(rider.pitch.axis)}，讓出${axisZh(rider.pitch.give)}。`,
          )
        : t('No pitch. Keep the v1 slice.', '不提要求，維持 v1。'),
      t(`Walk ${rider.v1.walkMin} min to the corridor.`, `走 ${rider.v1.walkMin} 分鐘到共乘路線。`),
    ],
  }
}

function scoreBlock(rider: MatchRider, lang: Lang): JudgeScoreBlock {
  const t = (en: string, zh: string) => pick(lang, en, zh)
  const vote =
    rider.scoreV2 > rider.scoreV1
      ? t('v2 scores higher than v1. Yes.', 'v2 比 v1 好，贊成。')
      : rider.scoreV2 === rider.scoreV1
        ? t('v2 ties v1. Not a yes.', 'v2 跟 v1 一樣，不算贊成。')
        : t('v2 scores lower than v1. Not a yes.', 'v2 比 v1 差，不贊成。')
  return {
    kind: 'score',
    letter: rider.riderId,
    label: t(`Agent ${rider.riderId} · score`, `代理人 ${rider.riderId} · 評分`),
    lines: [vote, t(`Your fare is NT$${rider.finalFare}.`, `你的車資是 NT$${rider.finalFare}。`)],
  }
}

function theaterRiderOrder(record: MatchRecord): MatchRider[] {
  const share = record.riders.filter((rider) => rider.outcome === 'share')
  const rest = record.riders.filter((rider) => rider.outcome !== 'share')
  return [...sortByBoard(share, record.sharePlan), ...sortByLetter(rest)]
}

function boardLetters(record: MatchRecord): JudgeLetter[] {
  return sortByBoard(
    record.riders.filter((rider) => rider.outcome === 'share'),
    record.sharePlan,
  ).map((rider) => rider.riderId)
}

function sortByBoard(riders: MatchRider[], plan: ShareRoutePlan | null): MatchRider[] {
  if (!plan) return sortByLetter(riders)
  return [...riders].sort((left, right) => {
    // 依真正的上車點排（集合點或門口）。
    const leftT = projectOntoSegment(plan.byRider[left.riderId]?.board ?? left.routePage.pickup, plan.spineA, plan.spineB).tLine
    const rightT = projectOntoSegment(plan.byRider[right.riderId]?.board ?? right.routePage.pickup, plan.spineA, plan.spineB).tLine
    if (leftT !== rightT) return leftT - rightT
    return left.riderId.localeCompare(right.riderId)
  })
}

function sortByLetter(riders: MatchRider[]): MatchRider[] {
  return [...riders].sort((left, right) => left.riderId.localeCompare(right.riderId))
}

function sliceDeltaCopy(rider: MatchRider, lang: Lang): string {
  const parts: string[] = []
  pushDelta(parts, pick(lang, 'walk', '走路'), rider.v2.walkMin - rider.v1.walkMin)
  pushDelta(parts, pick(lang, 'ride', '坐車'), rider.v2.rideMin - rider.v1.rideMin)
  pushDelta(parts, pick(lang, 'fare', '車資'), rider.v2.fare - rider.v1.fare)
  if (parts.length === 0) return ''
  return `${rider.riderId} ${parts.join(pick(lang, ', ', '、'))}`
}

function pushDelta(parts: string[], axis: string, delta: number): void {
  if (delta === 0) return
  parts.push(`${axis} ${signed(delta)}`)
}

function signed(delta: number): string {
  return delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`
}

// v2 不可讓任何人撞牆。會撞牆的 pitch 不採用。
// v2 會真的改路線；在這一團改不動路線的要求寫「做不到」。
function heldCopy(riders: MatchRider[], lang: Lang): string {
  const held = riders.filter((rider) => rider.pitchHeld)
  const unused = riders.filter((rider) => rider.pitchUnused)
  const parts: string[] = []
  if (held.length === 0) parts.push(pick(lang, 'Every pitch keeps all walls.', '每個要求都沒有讓人超出條件。'))
  else {
    const names = held.map((rider) => agentName(rider.riderId, lang)).join(' · ')
    parts.push(pick(lang, `Pitch held (would break a wall): ${names}.`, `暫不採用（會讓人超出條件）：${names}。`))
  }
  if (unused.length > 0) {
    const names = unused.map((rider) => agentName(rider.riderId, lang)).join(' · ')
    parts.push(
      pick(lang, `No route change possible for: ${names}.`, `路線改不動、這次做不到：${names}。`),
    )
  }
  return parts.join(' ')
}

function kickCopy(kicked: MatchRider[], lang: Lang): string {
  if (kicked.length === 0) return pick(lang, 'No wall kick.', '沒有人因條件被移出。')
  const names = sortByLetter(kicked)
    .map((rider) => agentName(rider.riderId, lang))
    .join(' · ')
  return pick(lang, `Wall kick: ${names}.`, `因條件移出：${names}。`)
}

function agentName(letter: JudgeLetter, lang: Lang): string {
  return pick(lang, `Agent ${letter}`, `代理人 ${letter}`)
}

function letterTail(letters: JudgeLetter[], lang: Lang): string {
  return letters.map((letter) => ` · ${agentName(letter, lang)}`).join('')
}

function agentList(letters: JudgeLetter[], lang: Lang): string {
  return letters.map((letter) => agentName(letter, lang)).join(' · ')
}

function countCopy(n: number, lang: Lang): string {
  if (lang === 'zh') return `${n} 位乘客`
  return n === 1 ? '1 rider' : `${n} riders`
}

function countWord(n: number): string {
  switch (n) {
    case 1:
      return 'One'
    case 2:
      return 'Two'
    case 3:
      return 'Three'
    case 4:
      return 'Four'
    default:
      return String(n)
  }
}

function priorityZh(priority: string | null): string {
  switch (priority) {
    case 'time':
      return '準時'
    case 'price':
      return '便宜'
    case 'walk':
      return '少走路'
    case 'direct':
      return '少繞路'
    default:
      return '備註'
  }
}

function axisZh(axis: SurplusAxis): string {
  switch (axis) {
    case 'fare':
      return '車資'
    case 'walk':
      return '走路'
    case 'ride':
      return '坐車時間'
    case 'ontime':
      return '準時抵達'
    default: {
      const _exhaustive: never = axis
      return _exhaustive
    }
  }
}

function pushPhrase(axis: SurplusAxis): string {
  switch (axis) {
    case 'fare':
      return 'fare'
    case 'walk':
      return 'a shorter walk'
    case 'ride':
      return 'a shorter ride'
    case 'ontime':
      return 'on-time arrival'
    default: {
      const _exhaustive: never = axis
      return _exhaustive
    }
  }
}

function givePhrase(axis: SurplusAxis): string {
  switch (axis) {
    case 'fare':
      return 'fare'
    case 'walk':
      return 'walk'
    case 'ride':
      return 'ride'
    case 'ontime':
      return 'on-time arrival'
    default: {
      const _exhaustive: never = axis
      return _exhaustive
    }
  }
}
