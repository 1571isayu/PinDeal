import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import accessIcon from '../assets/icon-pref-access.png'
import timeIcon from '../assets/icon-pref-time.png'
import walkIcon from '../assets/icon-pref-walk.png'
import arrowRightIcon from '../assets/arrow-sm-right-svgrepo-com.svg?url'
import taxiCtaIcon from '../assets/taxi-svgrepo-com.svg?url'
import taxiArt from '../assets/taxicartoon.png'
import bagIcon from '../assets/bag-svgrepo-com.svg?url'
import { readSessionUsername } from '../auth'
import { MapCanvas } from '../components/MapCanvas'
import { Screen } from '../components/Shell'
import { fetchDrivingRoute, straightRoute, type DrivingRoute } from '../directions'
import { riderCircles } from '../engine/corridor'
import { usernameForRider } from '../engine/match'
import { snapshotRoutePage, walkLimitOf } from '../engine/routePage'
import { placesOf } from '../components/RequirePlaces'
import { userBookingView } from '../geo'
import { useTrip } from '../TripContext'
import { useLang, useTr } from '../i18n'
import { PriorityPicker } from '../components/PriorityPicker'
import { WALK_MAX, WALK_MIN, worstDelayMin } from '../priority'
import type { RiderDemand } from '../types'

const NOTES_MAX = 300

function onScreenDistanceKm(distanceKm: number): number {
  return distanceKm < 10 ? Number(distanceKm.toFixed(1)) : Math.round(distanceKm)
}

function formatEta(durationMin: number, zh: boolean): string {
  const when = new Date(Date.now() + durationMin * 60_000)
  const hours = when.getHours()
  const minutes = String(when.getMinutes()).padStart(2, '0')
  if (zh) return `${hours >= 12 ? '下午' : '上午'} ${hours % 12 || 12}:${minutes}`
  const suffix = hours >= 12 ? 'PM' : 'AM'
  const hour12 = hours % 12 || 12
  return `${hour12}:${minutes} ${suffix}`
}

function formatDistance(distanceKm: number): string {
  return distanceKm < 10 ? distanceKm.toFixed(1) : String(Math.round(distanceKm))
}

export function DetailsScreen() {
  const navigate = useNavigate()
  const { you, setYou, joinCurrentMatch } = useTrip()
  const { lang } = useLang()
  const tr = useTr()
  const { origin, destination } = placesOf(you)
  const booking = useMemo(() => userBookingView(origin, destination, 0), [destination, origin])
  const [drive, setDrive] = useState<DrivingRoute>(() => straightRoute(origin, destination))
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => {
    let cancelled = false
    const fallback = straightRoute(origin, destination)
    setDrive(fallback)
    void fetchDrivingRoute(origin, destination).then((route) => {
      if (!cancelled) setDrive(route)
    })
    return () => {
      cancelled = true
    }
  }, [destination, origin])

  const patch = (partial: Partial<RiderDemand>) => setYou({ ...you, ...partial })
  const sharedCap = drive.durationMin + you.maxDetourMin
  const walkMin = walkLimitOf(you.accessibility, you.maxWalkMin)
  // 舊設定只有「願意多付錢準時到」的勾選：勾了當作「準時」。
  const priority = you.priority ?? (you.extraPay ? 'time' : null)
  const worst = worstDelayMin(walkMin, you.maxDetourMin)
  const walkCircles = useMemo(
    () => riderCircles(origin, destination, walkMin),
    [destination, origin, walkMin],
  )
  const notes = you.rawText.slice(0, NOTES_MAX)

  async function onMatch() {
    setError('')
    setPending(true)
    const routePage = snapshotRoutePage({
      pickup: origin,
      dropoff: destination,
      soloDurationMin: drive.durationMin,
      soloDistanceKm: onScreenDistanceKm(drive.distanceKm),
      extraTimeMin: you.maxDetourMin,
      maxWalkMin: you.maxWalkMin,
      bags: you.luggageCount,
      accessible: you.accessibility,
      extraPay: priority === 'time',
      notes: you.rawText,
    })
    const username = readSessionUsername() ?? usernameForRider(you.id)
    const result = await joinCurrentMatch({ username, demand: you, routePage }, lang)
    setPending(false)
    switch (result.ok) {
      case true:
        navigate('/ride/negotiate')
        return
      case false:
        setError(result.message)
        return
      default: {
        const _exhaustive: never = result
        return _exhaustive
      }
    }
  }

  return (
    <Screen>
      <div className="route-page">
        <header className="route-head">
          <button type="button" className="route-back" onClick={() => navigate('/ride/demand')} aria-label={tr('Back', '返回')}>
            ←
          </button>
          <div className="route-head-copy">
            <h2>{tr('Your route', '你的路線')}</h2>
            <p>{tr('Review your trip details and matching preferences', '確認行程與配對條件')}</p>
          </div>
          <img className="route-taxi" src={taxiArt} alt="" />
        </header>

        <div className="scroll">
          <div className="map-wrap tall route-map">
            <MapCanvas
              stops={booking.stops}
              polyline={drive.polyline}
              variant="direct"
              interactive
              walkCircles={walkCircles}
            />
          </div>

          <article className="route-eta">
            <div>
              <p className="route-kicker">{tr('Solo taxi', '自己搭')}</p>
              <strong>
                {drive.durationMin} {tr('min', '分鐘')}
              </strong>
              <p>
                {tr('Best driving path', '最佳行車路線')} · {formatDistance(drive.distanceKm)} km
              </p>
            </div>
            <div className="route-eta-right">
              <img src={taxiCtaIcon} alt="" />
              <p className="route-kicker">{tr('Estimated arrival', '預計抵達')}</p>
              <strong>{formatEta(drive.durationMin, lang === 'zh')}</strong>
            </div>
          </article>

          <section className="route-prefs">
            <h3>{tr('Matching preferences', '配對條件')}</h3>
            <p className="route-prefs-lead">{tr('Adjust your preferences to find the best match', '調整條件，找到最合適的共乘')}</p>

            <label className="route-pref">
              <span className="route-pref-top">
                <img src={timeIcon} alt="" />
                {tr('Max extra time in the taxi', '車上最多多坐')}
                <b>
                  {you.maxDetourMin} {tr('min', '分鐘')}
                </b>
              </span>
              <input
                type="range"
                min={0}
                max={30}
                value={you.maxDetourMin}
                onChange={(event) => patch({ maxDetourMin: Number(event.target.value) })}
              />
              <small className="route-pref-note">
                {tr(
                  `Time in the taxi only, compared with riding alone (up to ${sharedCap} min in the taxi).`,
                  `只算坐在車上的時間，跟自己搭比（車上最多坐 ${sharedCap} 分鐘）。`,
                )}
              </small>
            </label>

            <label className="route-pref">
              <span className="route-pref-top">
                <img src={walkIcon} alt="" />
                {tr('Max walk in total', '走路最多（上下車合計）')}
                <b>{walkMin === 0 ? tr('No walking', '不走路') : `${walkMin} ${tr('min', '分鐘')}`}</b>
              </span>
              <input
                type="range"
                min={WALK_MIN}
                max={WALK_MAX}
                value={walkMin}
                disabled={you.accessibility}
                onChange={(event) => patch({ maxWalkMin: Number(event.target.value) })}
              />
              {you.accessibility ? (
                <small className="route-pref-note">
                  {tr('Wheelchair riders are picked up and dropped off at the door.', '需要輪椅位的乘客在門口上下車。')}
                </small>
              ) : walkMin === 0 ? (
                <small className="route-pref-note">
                  {tr('The taxi picks you up and drops you off at the door.', '車子到門口接你，也送到門口。')}
                </small>
              ) : (
                <small className="route-pref-note">
                  {tr(
                    `Walk to the pickup plus walk from the dropoff, together (${WALK_MIN}–${WALK_MAX} min). Slide to 0 for door-to-door.`,
                    `走到上車點加上下車後走到目的地，兩段加起來（${WALK_MIN}–${WALK_MAX} 分鐘）。拉到 0 就是不走路，車子到門口接。`,
                  )}
                </small>
              )}
            </label>

            <p className="route-worst">
              {tr(
                `At most about ${worst} min later than riding alone (walk ${walkMin} + taxi ${you.maxDetourMin}).`,
                `最多可能比自己搭晚約 ${worst} 分鐘到（走路 ${walkMin} + 多坐 ${you.maxDetourMin}）。`,
              )}
            </p>

            <label className="route-pref">
              <span className="route-pref-top">
                <img src={bagIcon} alt="" />
                {tr('Bags', '行李')}
                <b>{you.luggageCount}</b>
              </span>
              <input
                type="range"
                min={0}
                max={4}
                value={you.luggageCount}
                onChange={(event) => patch({ luggageCount: Number(event.target.value) })}
              />
              <small className="route-pref-note">
                {tr(
                  'One shared taxi holds 2 bags in total, or 1 with a wheelchair.',
                  '一台共乘車全團最多 2 件行李；有輪椅時最多 1 件。',
                )}
              </small>
            </label>

            <div className="route-checks">
              <label className={`route-check ${you.accessibility ? 'route-check-on' : ''}`}>
                <input
                  type="checkbox"
                  checked={you.accessibility}
                  onChange={(event) => patch({ accessibility: event.target.checked })}
                />
                <span className="route-check-box" aria-hidden />
                <img src={accessIcon} alt="" />
                <span>
                  <b>{tr('Accessible vehicle', '無障礙車')}</b>
                  {tr('Request a wheelchair accessible taxi', '需要可以載輪椅的計程車')}
                </span>
              </label>
            </div>

            <div className="route-priority">
              <h4>{tr('What matters most', '我最在意')}</h4>
              <p>
                {tr(
                  'Pick one, or leave it. Riders who pick the same are matched first, and your agent pushes for it.',
                  '選一個，或不選。選一樣的人會優先湊在一起，你的代理人也會往這個方向幫你爭取。',
                )}
              </p>
              <PriorityPicker value={priority} onChange={(next) => patch({ priority: next, extraPay: false })} />
            </div>

            <label className="route-notes">
              <span className="route-pref-top">
                {tr('Other notes (optional)', '其他補充（選填）')}
                <b>
                  {notes.length}/{NOTES_MAX}
                </b>
              </span>
              <span className="route-notes-box">
                <svg className="route-notes-clip" viewBox="0 0 24 24" aria-hidden>
                  <path
                    d="M8 12.5V7.8A3.3 3.3 0 0 1 14.6 7.8v8.2a2.4 2.4 0 0 1-4.8 0V9.4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                  />
                </svg>
                <textarea
                  rows={2}
                  maxLength={NOTES_MAX}
                  value={notes}
                  onChange={(event) =>
                    patch({ rawText: event.target.value, extraDemand: event.target.value })
                  }
                />
              </span>
            </label>
          </section>
        </div>

        <div className="route-dock">
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <button type="button" className="route-dock-main" disabled={pending} onClick={() => void onMatch()}>
            {tr('Match nearby riders', '配對附近的乘客')}
            <img src={arrowRightIcon} alt="" />
          </button>
        </div>
      </div>
    </Screen>
  )
}
