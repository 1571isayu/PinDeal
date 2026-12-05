import L from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import { useTr } from '../i18n'
import { reverseGeocode } from '../maps'
import type { LatLng, Place } from '../types'

// 在地圖上設定地點（參考 55688）：大頭針固定在地圖中間，乘客拖動地圖，
// 停下來後用座標反查地址，按確認就用這個點。

type MapPinPickerProps = {
  field: 'origin' | 'destination'
  // 打開時地圖的中心：目前選的點，沒有就用新竹火車站附近。
  start: LatLng | null
  onConfirm: (place: Place) => void
  onClose: () => void
}

const DEFAULT_CENTER: LatLng = { lat: 24.8018, lng: 120.9717 }
// 停止拖動後等一下才查地址，避免一直送出查詢（Nominatim 限制每秒 1 次）。
const LOOKUP_DELAY_MS = 600

export function MapPinPicker({ field, start, onConfirm, onClose }: MapPinPickerProps) {
  const tr = useTr()
  const hostRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const [place, setPlace] = useState<Place | null>(null)
  const [moving, setMoving] = useState(false)
  const [locating, setLocating] = useState(false)
  const pickup = field === 'origin'

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const center = start ?? DEFAULT_CENTER
    const map = L.map(host, { zoomControl: false, attributionControl: true }).setView([center.lat, center.lng], 17)
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      maxZoom: 19,
      subdomains: 'abcd',
      attribution: '© OpenStreetMap © CARTO',
    }).addTo(map)
    mapRef.current = map

    let timer = 0
    let ticket = 0
    const lookup = () => {
      const { lat, lng } = map.getCenter()
      const mine = ++ticket
      void reverseGeocode(lat, lng).then((hit) => {
        // 只用最後一次停下來的結果。
        if (mine === ticket) setPlace(hit)
      })
    }
    map.on('movestart', () => {
      window.clearTimeout(timer)
      ticket += 1
      setMoving(true)
      setPlace(null)
    })
    map.on('moveend', () => {
      setMoving(false)
      window.clearTimeout(timer)
      timer = window.setTimeout(lookup, LOOKUP_DELAY_MS)
    })
    lookup()
    return () => {
      window.clearTimeout(timer)
      map.remove()
      mapRef.current = null
    }
  }, [start])

  function locateMe() {
    if (!navigator.geolocation) return
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false)
        mapRef.current?.setView([position.coords.latitude, position.coords.longitude], 17)
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 8000 },
    )
  }

  const title = pickup ? tr('Set pickup on map', '在地圖上設定上車點') : tr('Set dropoff on map', '在地圖上設定下車點')

  return (
    <div className="pin-picker" role="dialog" aria-label={title}>
      <header className="ride-head">
        <button type="button" className="back" onClick={onClose} aria-label={tr('Back', '返回')}>
          ←
        </button>
        <div className="ride-head-copy">
          <h2>{title}</h2>
        </div>
      </header>
      <div className="pin-picker-map">
        <div ref={hostRef} className="map-canvas" />
        <div className={`pin-picker-pin ${pickup ? 'pin-picker-pin-pickup' : 'pin-picker-pin-dropoff'} ${moving ? 'pin-picker-pin-up' : ''}`} aria-hidden>
          <span className="pin-picker-head" />
          <span className="pin-picker-stem" />
          <span className="pin-picker-shadow" />
        </div>
        <p className="pin-picker-hint">{tr('Move the map to place the pin', '拖動地圖，把大頭針移到要的位置')}</p>
        <button
          type="button"
          className="map-locate pin-picker-locate"
          onClick={locateMe}
          disabled={locating}
          aria-label={tr('Go to my location', '回到我的位置')}
        >
          <svg viewBox="0 0 24 24" aria-hidden>
            <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <path
              d="M12 4v2.4M12 17.6V20M4 12h2.4M17.6 12H20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      <div className="pin-picker-sheet">
        <p className="pin-picker-kicker">{pickup ? tr('Pickup', '上車') : tr('Dropoff', '下車')}</p>
        {place && !moving ? (
          <>
            <strong>{place.name}</strong>
            {place.address !== place.name ? <small>{place.address}</small> : null}
          </>
        ) : (
          <strong className="pin-picker-loading">{tr('Finding the address…', '正在查詢地址…')}</strong>
        )}
        <button type="button" className="cta" disabled={!place || moving} onClick={() => place && onConfirm(place)}>
          {pickup ? tr('Confirm pickup', '確認上車點') : tr('Confirm dropoff', '確認下車點')}
        </button>
      </div>
    </div>
  )
}
