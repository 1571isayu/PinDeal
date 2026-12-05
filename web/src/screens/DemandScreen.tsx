import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Screen, StepHeader } from '../components/Shell'
import { PlacePicker } from '../components/PlacePicker'
import { useTr } from '../i18n'
import { useTrip } from '../TripContext'
import type { Place, RiderDemand } from '../types'

export function DemandScreen() {
  const navigate = useNavigate()
  const { you, setYou } = useTrip()
  const tr = useTr()
  const [picking, setPicking] = useState<'origin' | 'destination' | null>(null)

  const origin = you.origin
  const destination = you.destination
  const ready = origin != null && destination != null
  const patch = (partial: Partial<RiderDemand>) => setYou({ ...you, ...partial })

  function applyPlace(field: 'origin' | 'destination', place: Place) {
    patch(field === 'origin' ? { origin: place } : { destination: place })
  }

  function goDetails() {
    setPicking(null)
    if (ready) navigate('/ride/details')
  }

  return (
    <Screen>
      <StepHeader title={tr('Your trip', '你的行程')} onBack={() => navigate('/')} />
      <div className="scroll">
        <label className="field">
          <span>{tr('Pickup', '上車')}</span>
          <button type="button" className="place-btn" onClick={() => setPicking('origin')}>
            {origin ? (
              <>
                {origin.name}
                <small>{origin.address}</small>
              </>
            ) : (
              <span className="place-empty">{tr('Choose pickup', '選擇上車地點')}</span>
            )}
          </button>
        </label>
        <label className="field">
          <span>{tr('Dropoff', '下車')}</span>
          <button type="button" className="place-btn" onClick={() => setPicking('destination')}>
            {destination ? (
              <>
                {destination.name}
                <small>{destination.address}</small>
              </>
            ) : (
              <span className="place-empty">{tr('Choose dropoff', '選擇下車地點')}</span>
            )}
          </button>
        </label>
      </div>
      <div className="dock">
        <button type="button" className="cta" onClick={goDetails} disabled={!ready}>
          {tr('Confirm', '確認')}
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
