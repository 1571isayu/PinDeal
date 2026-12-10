import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { readSessionUsername } from '../auth'
import { MapCanvas } from '../components/MapCanvas'
import { Screen, StepHeader } from '../components/Shell'
import { fetchDrivingRoute, straightRoute } from '../directions'
import { bookingMapView, sliceShareDrive } from '../engine/bookingMap'
import { usernameForRider } from '../engine/match'
import { fetchMatch, leaveMatch } from '../engine/matchApi'
import { boardRide } from '../engine/rideApi'
import { cancelNotice, minutesUntil, rideProgress, rideStatusCopy } from '../engine/rideCopy'
import { useRide } from '../useRide'
import { ownWalkCircles, payView, trackFare } from '../engine/matchView'
import { soloFareFromDemand } from '../engine/taxiTariff'
import { placesOf } from '../components/RequirePlaces'
import { interpolate } from '../geo'
import { youBoardCopy } from '../labels'
import { useLang, useTr } from '../i18n'
import { useTrip } from '../TripContext'
import { useStable } from '../useStable'
import type { LatLng } from '../types'

export function TrackScreen() {
  const navigate = useNavigate()
  const { you, resetTrip, match, absorbMatch } = useTrip()
  const username = readSessionUsername() ?? usernameForRider(you.id)
  const { lang } = useLang()
  const tr = useTr()
  const view = match ? payView(match, username, lang) : null
  const { ride, nowMs, setRide } = useRide()
  const fare = ride?.charged ?? ride?.payable ?? trackFare(match, username, soloFareFromDemand(you))
  const [busy, setBusy] = useState(false)
  const t = rideProgress(ride, nowMs)
  const eta = minutesUntil(ride?.pickupAt ?? null, nowMs, ride?.timeScale)
  const finished = ride?.status === 'done' || ride?.status === 'cancelled' || ride?.status === 'no_show'
  const { origin, destination } = placesOf(you)
  // 每秒輪詢會拿到新的團檔；上下車點沒變時沿用同一個 booking，路線才不會一直重畫。
  const booking = useStable(
    useMemo(() => bookingMapView(match, username, origin, destination), [match, username, destination, origin]),
  )
  const walkCircles = ownWalkCircles(match, username, { origin, destination, maxWalkMin: you.maxWalkMin })
  const ownPickup = origin
  const boardLine = youBoardCopy(booking.boardOrder, lang)
  const [driveLine, setDriveLine] = useState(() =>
    sliceShareDrive(straightRoute(booking.origin, booking.dest, booking.vias).polyline, booking),
  )

  useEffect(() => {
    let cancelled = false
    setDriveLine(sliceShareDrive(straightRoute(booking.origin, booking.dest, booking.vias).polyline, booking))
    void fetchDrivingRoute(booking.origin, booking.dest, booking.vias).then((route) => {
      if (!cancelled) setDriveLine(sliceShareDrive(route.polyline, booking))
    })
    return () => {
      cancelled = true
    }
  }, [booking])

  useEffect(() => {
    if (view) return
    let cancelled = false
    void fetchMatch()
      .then((record) => {
        if (!cancelled) absorbMatch(record)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [absorbMatch, view])

  async function onBoard() {
    setBusy(true)
    const next = await boardRide()
    setBusy(false)
    if (next) setRide(next)
  }

  async function onCancel() {
    setBusy(true)
    const result = await leaveMatch()
    setBusy(false)
    if (result) setRide(ride ? { ...ride, status: 'cancelled', fee: result.fee } : null)
  }

  const taxi: LatLng = interpolate(driveLine, t)

  return (
    <Screen>
      <StepHeader title={tr('Live trip', '行程追蹤')} onBack={() => navigate('/')} />
      <div className="scroll">
        <div className="eta-bar">
          <div>
            <p className="eyebrow">{tr('Taxi ETA', '車子抵達')}</p>
            <strong>{ride?.status === 'dispatched'
                ? `${eta} ${tr('min', '分鐘')}`
                : ride?.status === 'arrived'
                  ? tr('Here', '已抵達')
                  : '—'}</strong>
          </div>
          <div>
            <p className="eyebrow">{ride?.status === 'done' ? tr('Charged', '已扣款') : tr('Your fare', '你的車資')}</p>
            <strong>NT${fare}</strong>
          </div>
        </div>
        {ride?.taxi ? (
          <article className="taxi-info">
            <strong className="taxi-plate">{ride.taxi.plate}</strong>
            <span>
              {tr(ride.taxi.color, ride.taxi.color === 'Yellow' ? '黃色' : ride.taxi.color === 'Black' ? '黑色' : ride.taxi.color)} {ride.taxi.model} ({ride.taxi.year})
              {ride.taxi.accessible ? ` · ${tr('Wheelchair accessible', '無障礙車')}` : ''}
              {ride.taxi.vehicle === 'large' ? ` · ${tr('Large taxi (6 seats)', '大車（6 人座）')}` : ''}
            </span>
            <span>
              {ride.taxi.driverName} · ★ {ride.taxi.rating.toFixed(1)} · {tr('License', '執業登記證')} {ride.taxi.driverLicense}
            </span>
          </article>
        ) : null}
        <div className="map-wrap tall">
          <MapCanvas
            stops={booking.stops}
            polyline={driveLine}
            taxi={taxi}
            you={{ lat: ownPickup.lat, lng: ownPickup.lng }}
            variant="booking"
            walkCircles={walkCircles}
            walkPolylines={booking.walkPolylines}
          />
        </div>
        <p className="status-line">{ride ? rideStatusCopy(ride, nowMs, lang) : tr('Loading your taxi…', '正在讀取叫車狀態…')}</p>
        <p className="status-line">{boardLine}</p>
      </div>
      <div className="dock">
        {ride?.status === 'arrived' ? (
          <button type="button" className="cta" disabled={busy} onClick={() => void onBoard()}>
            {tr("I'm in the taxi", '我已上車')}
          </button>
        ) : null}
        {finished ? (
          <button
            type="button"
            className="cta"
            onClick={() => {
              resetTrip()
              navigate('/')
            }}
          >
            {tr('Done', '完成')}
          </button>
        ) : null}
        {ride && !finished && ride.status !== 'on_board' ? (
          <>
            <button type="button" className="ghost-btn" disabled={busy} onClick={() => void onCancel()}>
              {tr('Cancel ride', '取消叫車')}
            </button>
            <p className="ride-note">{cancelNotice(ride, nowMs, lang)}</p>
          </>
        ) : null}
      </div>
    </Screen>
  )
}
