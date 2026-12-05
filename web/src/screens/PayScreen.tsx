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
import { useTrip } from '../TripContext'

function sliceDrive(route: DrivingRoute, booking: ReturnType<typeof bookingMapView>): DrivingRoute {
  return { ...route, polyline: sliceShareDrive(route.polyline, booking) }
}

function driveSummary(drive: DrivingRoute): string {
  const km = drive.distanceKm < 10 ? drive.distanceKm.toFixed(1) : String(Math.round(drive.distanceKm))
  return `Est. ride ${drive.durationMin} min · ${km} km`
}

function PaxBadge({ count }: { count: number }) {
  return (
    <span className="pax-badge" aria-label={`${count} passengers`}>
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
  const [calling, setCalling] = useState(false)
  const [cancelNote, setCancelNote] = useState('')
  const { ride, nowMs, setRide } = useRide()
  const ended = ride?.status === 'cancelled' || ride?.status === 'no_show'
  const username = readSessionUsername() ?? usernameForRider(you.id)
  const { origin, destination } = placesOf(you)
  const booking = useMemo(
    () => bookingMapView(match, username, origin, destination),
    [match, username, destination, origin],
  )
  const [drive, setDrive] = useState<DrivingRoute>(() =>
    straightRoute(booking.origin, booking.dest, booking.vias),
  )
  const view = match ? payView(match, username) : null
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
    else setCancelNote('Could not call a taxi. Try again.')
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
        <button type="button" className="booking-back" onClick={() => navigate('/ride/details')} aria-label="Back">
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
                  {view?.title ?? 'Negotiation result'}
                  <PaxBadge count={view?.shareCount ?? 0} />
                </h3>
                <p className="taxi-eta">{driveSummary(drive)}</p>
                {view && view.shareCount >= 2 ? (
                  <p className="taxi-board">{youAreNthRiderCopy(username, booking.boardOrder)}</p>
                ) : null}
                {view?.plan && view.plan !== view.title ? <p>{view.plan}</p> : null}
                <p className="taxi-ok">If no car is nearby, search expands to more taxis.</p>
              </div>
            </div>
            {view ? (
              <div className="taxi-price">
                <strong className="taxi-fare">NT${ride?.payable ?? view.fare}</strong>
                {ride?.lockedFare != null ? <small>Fixed fare. It will not go up.</small> : null}
              </div>
            ) : null}
          </article>
          {ride ? <p className="ride-status">{rideStatusCopy(ride, nowMs)}</p> : null}
          <div className="pay-row">
            <span>Test payment (no real charge)</span>
            <span>Charged after drop-off</span>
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
              Back to start
            </button>
          ) : (
            <>
              <button
                type="button"
                className="cta"
                disabled={!view || calling || ride?.status === 'waiting_others'}
                onClick={() => void onCallTaxi()}
              >
                {ride?.status === 'waiting_others' ? 'Waiting for other riders' : `Call taxi now · NT$${ride?.payable ?? view?.fare ?? 0}`}
              </button>
              <button type="button" className="ghost-btn" disabled={leaving} onClick={() => void onCancel()}>
                Cancel ride
              </button>
              <p className="ride-note">{cancelNote || cancelNotice(ride, nowMs)}</p>
            </>
          )}
        </div>
      </div>
    </Screen>
  )
}
