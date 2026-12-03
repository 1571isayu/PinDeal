import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Screen, StepHeader } from '../components/Shell'
import { PlacePicker } from '../components/PlacePicker'
import { placeOrNull, rememberPlace } from '../geo'
import { useTrip } from '../TripContext'
import type { Place, RiderDemand } from '../types'

export function DemandScreen() {
  const navigate = useNavigate()
  const { you, setYou } = useTrip()
  const [picking, setPicking] = useState<'origin' | 'destination' | null>(null)

  const origin = placeOrNull(you.originId)
  const destination = placeOrNull(you.destinationId)
  const ready = origin != null && destination != null
  const patch = (partial: Partial<RiderDemand>) => setYou({ ...you, ...partial })

  function applyPlace(field: 'origin' | 'destination', place: Place) {
    const saved = rememberPlace(place)
    patch(field === 'origin' ? { originId: saved.id } : { destinationId: saved.id })
  }

  function goDetails() {
    setPicking(null)
    if (ready) navigate('/ride/details')
  }

  return (
    <Screen>
      <StepHeader title="Your trip" onBack={() => navigate('/')} />
      <div className="scroll">
        <label className="field">
          <span>Pickup</span>
          <button type="button" className="place-btn" onClick={() => setPicking('origin')}>
            {origin ? (
              <>
                {origin.name}
                <small>{origin.address}</small>
              </>
            ) : (
              <span className="place-empty">Choose pickup</span>
            )}
          </button>
        </label>
        <label className="field">
          <span>Dropoff</span>
          <button type="button" className="place-btn" onClick={() => setPicking('destination')}>
            {destination ? (
              <>
                {destination.name}
                <small>{destination.address}</small>
              </>
            ) : (
              <span className="place-empty">Choose dropoff</span>
            )}
          </button>
        </label>
      </div>
      <div className="dock">
        <button type="button" className="cta" onClick={goDetails} disabled={!ready}>
          Confirm
        </button>
      </div>

      {picking ? (
        <PlacePicker
          picking={picking}
          origin={origin}
          destination={destination}
          onPick={applyPlace}
          onConfirm={goDetails}
          onClose={() => setPicking(null)}
        />
      ) : null}
    </Screen>
  )
}
