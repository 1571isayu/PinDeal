import { useEffect, useState } from 'react'
import { fillGooglePlace, searchAddresses } from '../maps'
import { rememberPlace, searchLocal } from '../geo'
import { useTr } from '../i18n'
import { SLOT_LABELS } from '../labels'
import { useTrip } from '../TripContext'
import { MapPinPicker } from './MapPinPicker'
import type { Place, SavedSlotId } from '../types'

type PlacePickerProps = {
  picking: 'origin' | 'destination'
  // null：還沒選。
  origin: Place | null
  destination: Place | null
  onPick: (field: 'origin' | 'destination', place: Place) => void
  onConfirm: () => void
  onClose: () => void
  // true：還不能確認（例如上下車點還沒選齊）。
  confirmDisabled?: boolean
}

export function PlacePicker({
  picking,
  origin,
  destination,
  onPick,
  onConfirm,
  onClose,
  confirmDisabled = false,
}: PlacePickerProps) {
  const { savedSlots, recents, setSavedPlace, pushRecent } = useTrip()
  const tr = useTr()
  const [focus, setFocus] = useState<'origin' | 'destination'>(picking)
  const [query, setQuery] = useState(picking === 'origin' ? (origin?.name ?? '') : (destination?.name ?? ''))
  const [hits, setHits] = useState<Place[]>([])
  const [savingSlot, setSavingSlot] = useState<SavedSlotId | null>(null)
  const [pinOpen, setPinOpen] = useState(false)

  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed.length < 1) {
      setHits([])
      return
    }
    setHits(searchLocal(trimmed))
    let cancelled = false
    const timer = window.setTimeout(() => {
      void searchAddresses(trimmed).then((places) => {
        if (!cancelled) setHits(places)
      })
    }, 160)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query])

  function showField(field: 'origin' | 'destination') {
    setFocus(field)
    setQuery(field === 'origin' ? (origin?.name ?? '') : (destination?.name ?? ''))
    setHits([])
  }

  async function choose(place: Place) {
    const filled =
      place.lat === 0 && place.lng === 0 ? await fillGooglePlace(place.id) : rememberPlace(place)
    if (!filled) return
    onPick(focus, filled)
    pushRecent(filled)
    if (savingSlot) {
      setSavedPlace(savingSlot, filled)
      setSavingSlot(null)
    }
    setHits([])
    // 選完上車點、下車點還沒選：直接跳到下車點。
    if (focus === 'origin' && !destination) {
      setFocus('destination')
      setQuery('')
      return
    }
    setQuery(filled.name)
  }

  function applySaved(place: Place) {
    void choose(place)
  }

  const title = focus === 'origin' ? tr('Set pickup', '設定上車地點') : tr('Set dropoff', '設定下車地點')
  // 還沒打字（輸入框裡是已選好的地點名稱）時不展開建議清單。
  const chosenName = focus === 'origin' ? origin?.name : destination?.name
  const openDropdown = hits.length > 0 && query.trim().length > 0 && query !== chosenName

  return (
    <div className="place-editor" role="dialog" aria-label={title}>
      <header className="ride-head">
        <button type="button" className="back" onClick={onClose} aria-label={tr('Back', '返回')}>
          ←
        </button>
        <div className="ride-head-copy">
          <h2>{title}</h2>
        </div>
      </header>

      <div className="stops-card">
        <label className={`stop-row ${focus === 'origin' ? 'stop-on' : ''}`}>
          <i className="stop-dot stop-dot-pickup" />
          <span>{tr('Pickup', '上車')}</span>
          <input
            value={focus === 'origin' ? query : (origin?.name ?? '')}
            placeholder={tr('Pickup address', '上車地址')}
            onFocus={() => showField('origin')}
            onChange={(event) => {
              setFocus('origin')
              setQuery(event.target.value)
            }}
          />
          {focus === 'origin' && query ? (
            <button type="button" className="clear-x" onClick={() => setQuery('')} aria-label={tr('Clear', '清除')}>
              ×
            </button>
          ) : null}
        </label>
        <label className={`stop-row ${focus === 'destination' ? 'stop-on' : ''}`}>
          <i className="stop-dot stop-dot-dropoff" />
          <span>{tr('Dropoff', '下車')}</span>
          <input
            value={focus === 'destination' ? query : (destination?.name ?? '')}
            placeholder={tr('Dropoff address', '下車地址')}
            onFocus={() => showField('destination')}
            onChange={(event) => {
              setFocus('destination')
              setQuery(event.target.value)
            }}
          />
          {focus === 'destination' && query ? (
            <button type="button" className="clear-x" onClick={() => setQuery('')} aria-label={tr('Clear', '清除')}>
              ×
            </button>
          ) : null}
        </label>
        {openDropdown ? (
          <ul className="place-list place-list-inline">
            {hits.map((place) => (
              <li key={place.id}>
                <button type="button" onClick={() => void choose(place)}>
                  <b>{place.name}</b>
                  <small>{place.address}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="shortcut-row">
        {savedSlots.map((slot) => (
          <button
            key={slot.id}
            type="button"
            className={`chip ${savingSlot === slot.id ? 'chip-on' : ''}`}
            onClick={() => {
              if (slot.place) {
                applySaved(slot.place)
                return
              }
              setSavingSlot(slot.id)
            }}
          >
            +{' '}
            {slot.place
              ? tr(...SLOT_LABELS[slot.id])
              : tr(`Add ${SLOT_LABELS[slot.id][0].toLowerCase()}`, `新增${SLOT_LABELS[slot.id][1]}`)}
          </button>
        ))}
      </div>

      {recents.length > 0 && !openDropdown ? (
        <section className="history">
          <h3 className="section-label">{tr('Recent', '最近')}</h3>
          <ul className="history-list">
            {recents.map((place) => (
              <li key={place.id}>
                <button type="button" onClick={() => applySaved(place)}>
                  <b>{place.name}</b>
                  <small>{place.address}</small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <button type="button" className="map-set-row" onClick={() => setPinOpen(true)}>
        <span className="map-set-ico" aria-hidden>
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path
              d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <circle cx="12" cy="10" r="2.2" fill="currentColor" />
          </svg>
        </span>
        <span>
          <b>{tr('Set location on map', '在地圖上設定地點')}</b>
          <small>{tr('Move the map to place a pin', '拖動地圖，用大頭針選位置')}</small>
        </span>
        <span className="map-set-arrow" aria-hidden>
          ›
        </span>
      </button>

      {pinOpen ? (
        <MapPinPicker
          field={focus}
          start={focus === 'origin' ? origin : destination}
          onClose={() => setPinOpen(false)}
          onConfirm={(place) => {
            setPinOpen(false)
            void choose(place)
          }}
        />
      ) : null}

      <div className="dock">
        <button type="button" className="cta" onClick={onConfirm} disabled={confirmDisabled}>
          {tr('Confirm', '確認')}
        </button>
      </div>
    </div>
  )
}
