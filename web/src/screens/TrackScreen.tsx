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
import { useTrip } from '../TripContext'
import type { LatLng } from '../types'

export function TrackScreen() {
  const navigate = useNavigate()
  const { you, resetTrip, match, absorbMatch } = useTrip()
  const username = readSessionUsername() ?? usernameForRider(you.id)
  const view = match ? payView(match, username) : null
  const { ride, nowMs, setRide } = useRide()
  const fare = ride?.charged ?? ride?.payable ?? trackFare(match, username, soloFareFromDemand(you))
  const [busy, setBusy] = useState(false)
  const t = rideProgress(ride, nowMs)
  const eta = minutesUntil(ride?.pickupAt ?? null, nowMs)
  const finished = ride?.status === 'done' || ride?.status === 'cancelled' || ride?.status === 'no_show'
  const { origin, destination } = placesOf(you)
  const booking = useMemo(
    () => bookingMapView(match, username, origin, destination),
    [match, username, destination, origin],
  )
  const walkCircles = ownWalkCircles(match, username, { origin, destination, maxWalkMin: you.maxWalkMin })
  const ownPickup = origin
  const boardLine = youBoardCopy(booking.boardOrder)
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
      <StepHeader title="Live trip" onBack={() => navigate('/')} />
      <div className="scroll">
        <div className="eta-bar">
          <div>
            <p className="eyebrow">Taxi ETA</p>
            <strong>{ride?.status === 'dispatched' ? `${eta} min` : ride?.status === 'arrived' ? 'Here' : '—'}</strong>
          </div>
          <div>
            <p className="eyebrow">{ride?.status === 'done' ? 'Charged' : 'Your fare'}</p>
            <strong>NT${fare}</strong>
          </div>
        </div>
        {ride?.taxi ? (
          <article className="taxi-info">
            <strong className="taxi-plate">{ride.taxi.plate}</strong>
            <span>
              {ride.taxi.color} {ride.taxi.model} ({ride.taxi.year})
              {ride.taxi.accessible ? ' · Wheelchair accessible' : ''}
            </span>
            <span>
              {ride.taxi.driverName} · ★ {ride.taxi.rating.toFixed(1)} · License {ride.taxi.driverLicense}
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
        <p className="status-line">{ride ? rideStatusCopy(ride, nowMs) : 'Loading your taxi…'}</p>
        <p className="status-line">{boardLine}</p>
      </div>
      <div className="dock">
        {ride?.status === 'arrived' ? (
          <button type="button" className="cta" disabled={busy} onClick={() => void onBoard()}>
            I&apos;m in the taxi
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
            Done
          </button>
        ) : null}
        {ride && !finished && ride.status !== 'on_board' ? (
          <>
            <button type="button" className="ghost-btn" disabled={busy} onClick={() => void onCancel()}>
              Cancel ride
            </button>
            <p className="ride-note">{cancelNotice(ride, nowMs)}</p>
          </>
        ) : null}
      </div>
    </Screen>
  )
}
