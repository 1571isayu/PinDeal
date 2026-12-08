import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { readSessionUsername } from '../auth'
import { MapCanvas } from '../components/MapCanvas'
import { Screen } from '../components/Shell'
import { fetchDrivingRoute, straightRoute, type DrivingRoute } from '../directions'
import { bookingMapView, sliceShareDrive } from '../engine/bookingMap'
import { usernameForRider } from '../engine/match'
import { fetchMatch, leaveMatch, MATCH_POLL_MS } from '../engine/matchApi'
import { confirmRide } from '../engine/rideApi'
import { cancelNotice, isTaxiOnTheWay, rideStatusCopy } from '../engine/rideCopy'
import { useRide } from '../useRide'
import { ownWalkCircles, payView } from '../engine/matchView'
import { placesOf } from '../components/RequirePlaces'
import { youAreNthRiderCopy } from '../labels'
import { pick, useLang, useTr, type Lang } from '../i18n'
import { useTrip } from '../TripContext'
import { useStable } from '../useStable'

function sliceDrive(route: DrivingRoute, booking: ReturnType<typeof bookingMapView>): DrivingRoute {
  return { ...route, polyline: sliceShareDrive(route.polyline, booking) }
}

function driveSummary(drive: DrivingRoute, lang: Lang): string {
  const km = drive.distanceKm < 10 ? drive.distanceKm.toFixed(1) : String(Math.round(drive.distanceKm))
  return pick(lang, `Est. ride ${drive.durationMin} min · ${km} km`, `預估車程 ${drive.durationMin} 分鐘 · ${km} km`)
}

function PaxBadge({ count }: { count: number }) {
  const tr = useTr()
  return (
    <span className="pax-badge" aria-label={tr(`${count} passengers`, `${count} 位乘客`)}>
      <svg viewBox="0 0 24 24" aria-hidden>
        <path
          fill="currentColor"
          d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm0 2c-3.3 0-10 1.7-10 5v2h20v-2c0-3.3-6.7-5-10-5z"
        />
      </svg>
      <b>{count}</b>
    </span>
  )
}

export function PayScreen() {
  const navigate = useNavigate()
  const { match, absorbMatch, you, resetTrip } = useTrip()
  const [leaving, setLeaving] = useState(false)
  const { lang } = useLang()
  const tr = useTr()
  const [calling, setCalling] = useState(false)
  const [cancelNote, setCancelNote] = useState('')
  const { ride, nowMs, setRide } = useRide()
  const ended = ride?.status === 'cancelled' || ride?.status === 'no_show'
  const username = readSessionUsername() ?? usernameForRider(you.id)
  const { origin, destination } = placesOf(you)
  // 每秒輪詢會拿到新的團檔；上下車點沒變時沿用同一個 booking，路線才不會一直重畫。
  const booking = useStable(
    useMemo(() => bookingMapView(match, username, origin, destination), [match, username, destination, origin]),
  )
  const [drive, setDrive] = useState<DrivingRoute>(() =>
    straightRoute(booking.origin, booking.dest, booking.vias),
  )
  const view = match ? payView(match, username, lang) : null
  const walkCircles = ownWalkCircles(match, username, { origin, destination, maxWalkMin: you.maxWalkMin })

  // 定時更新：同團有人取消時，伺服器會重算，這裡要拿到新的車資與路線。
  useEffect(() => {
    if (ended) return
    let cancelled = false
    const pull = () => {
      void fetchMatch()
        .then((record) => {
          if (!cancelled) absorbMatch(record)
        })
        .catch(() => undefined)
    }
    pull()
    const timer = window.setInterval(pull, MATCH_POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [absorbMatch, ended])

  // 派車後到 Track 頁看車。
  useEffect(() => {
    if (isTaxiOnTheWay(ride)) navigate('/ride/track')
  }, [navigate, ride])

  async function onCancel() {
    setLeaving(true)
    const result = await leaveMatch()
    setLeaving(false)
    if (!result) return
    resetTrip()
    navigate('/ride/details')
  }

  async function onCallTaxi() {
    setCalling(true)
    const next = await confirmRide()
    setCalling(false)
    if (next) setRide(next)
    else setCancelNote(tr('Could not call a taxi. Try again.', '叫車失敗，請再試一次。'))
  }

  useEffect(() => {
    let cancelled = false
    const fallback = sliceDrive(straightRoute(booking.origin, booking.dest, booking.vias), booking)
    setDrive(fallback)
    void fetchDrivingRoute(booking.origin, booking.dest, booking.vias).then((route) => {
      if (!cancelled) setDrive(sliceDrive(route, booking))
    })
    return () => {
      cancelled = true
    }
  }, [booking])

  return (
    <Screen>
      <div className="booking">
        <button type="button" className="booking-back" onClick={() => navigate('/ride/details')} aria-label={tr('Back', '返回')}>
          ←
        </button>
        <div className="map-wrap booking-map">
          <MapCanvas
            stops={booking.stops}
            polyline={drive.polyline}
            variant="booking"
            interactive
            walkCircles={walkCircles}
            walkPolylines={booking.walkPolylines}
          />
        </div>
        <div className="booking-sheet">
          <article className="taxi-card">
            <div className="taxi-copy">
              <p className="taxi-emoji" aria-hidden>
                🚕
              </p>
              <div>
                <h3>
                  {view?.title ?? tr('Negotiation result', '協商結果')}
                  <PaxBadge count={view?.shareCount ?? 0} />
                </h3>
                <p className="taxi-eta">{driveSummary(drive, lang)}</p>
                {view && view.shareCount >= 2 ? (
                  <p className="taxi-board">{youAreNthRiderCopy(username, booking.boardOrder, lang)}</p>
                ) : null}
                {view?.plan && view.plan !== view.title ? <p>{view.plan}</p> : null}
                <p className="taxi-ok">
                  {tr('If no car is nearby, search expands to more taxis.', '附近沒有車時，會擴大範圍找車。')}
                </p>
              </div>
            </div>
            {view ? (
              <div className="taxi-price">
                <strong className="taxi-fare">NT${ride?.payable ?? view.fare}</strong>
                {ride?.lockedFare != null ? <small>{tr('Fixed fare. It will not go up.', '一口價，不會變貴。')}</small> : null}
              </div>
            ) : null}
          </article>
          {ride ? <p className="ride-status">{rideStatusCopy(ride, nowMs, lang)}</p> : null}
          <div className="pay-row">
            <span>{tr('Test payment (no real charge)', '測試付款（不會真的扣款）')}</span>
            <span>{tr('Charged after drop-off', '下車後扣款')}</span>
          </div>
          {ended ? (
            <button
              type="button"
              className="cta"
              onClick={() => {
                resetTrip()
                navigate('/ride/details')
              }}
            >
              {tr('Back to start', '回到開始')}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="cta"
                disabled={!view || calling || ride?.status === 'waiting_others'}
                onClick={() => void onCallTaxi()}
              >
                {ride?.status === 'waiting_others'
                  ? tr('Waiting for other riders', '等其他乘客確認')
                  : `${tr('Call taxi now', '立即叫車')} · NT$${ride?.payable ?? view?.fare ?? 0}`}
              </button>
              <button type="button" className="ghost-btn" disabled={leaving} onClick={() => void onCancel()}>
                {tr('Cancel ride', '取消叫車')}
              </button>
              <p className="ride-note">{cancelNote || cancelNotice(ride, nowMs, lang)}</p>
            </>
          )}
        </div>
      </div>
    </Screen>
  )
}
