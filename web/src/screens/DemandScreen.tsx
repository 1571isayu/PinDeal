import { useNavigate } from 'react-router-dom'
import { Screen } from '../components/Shell'
import { PlacePicker } from '../components/PlacePicker'
import { useTrip } from '../TripContext'
import type { Place } from '../types'

// 開始共乘後直接進到選地點：先選上車點（已經有上車點時先選下車點）。
// 上下車點都選好、按確認才到路線頁。按返回回首頁。
export function DemandScreen() {
  const navigate = useNavigate()
  const { you, setYou } = useTrip()
  const origin = you.origin
  const destination = you.destination
  const ready = origin != null && destination != null

  function applyPlace(field: 'origin' | 'destination', place: Place) {
    setYou({ ...you, ...(field === 'origin' ? { origin: place } : { destination: place }) })
  }

  return (
    <Screen>
      <PlacePicker
        picking={origin == null || destination != null ? 'origin' : 'destination'}
        origin={origin}
        destination={destination}
        onPick={applyPlace}
        confirmDisabled={!ready}
        onConfirm={() => {
          if (ready) navigate('/ride/details')
        }}
        onClose={() => navigate('/')}
      />
    </Screen>
  )
}
