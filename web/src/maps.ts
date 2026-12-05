import { haversineKm } from './engine/corridor'
import { nearestPlace, rememberPlace, searchLocal } from './geo'
import type { Place } from './types'
import { mapLanguageOf, pick, readLang } from './lang'

type GoogleAutocompleteService = {
  getPlacePredictions: (
    request: { input: string; componentRestrictions?: { country: string } },
    callback: (predictions: { place_id: string; description: string }[] | null) => void,
  ) => void
}

type GooglePlacesService = {
  getDetails: (
    request: { placeId: string; fields: string[] },
    callback: (
      result: {
        name?: string
        formatted_address?: string
        geometry?: { location?: { lat: () => number; lng: () => number } }
      } | null,
    ) => void,
  ) => void
}

type GoogleMapsApi = {
  maps: {
    TravelMode?: { DRIVING: string }
    DirectionsService?: new () => {
      route: (
        request: {
          origin: { lat: number; lng: number }
          destination: { lat: number; lng: number }
          travelMode: string
          waypoints?: { location: { lat: number; lng: number } }[]
        },
        callback: (result: unknown, status: string) => void,
      ) => void
    }
    Geocoder?: new () => {
      geocode: (
        request: { location: { lat: number; lng: number } },
        callback: (results: { formatted_address?: string; place_id?: string }[] | null, status: string) => void,
      ) => void
    }
    places: {
      AutocompleteService: new () => GoogleAutocompleteService
      PlacesService: new (attrContainer: HTMLElement) => GooglePlacesService
    }
  }
}

declare global {
  interface Window {
    google?: GoogleMapsApi
  }
}

let loadPromise: Promise<GoogleMapsApi | null> | null = null

export function googleMapsKey(): string {
  return import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? ''
}

export function loadGoogleMaps(): Promise<GoogleMapsApi | null> {
  const key = googleMapsKey()
  if (!key) return Promise.resolve(null)
  if (window.google?.maps?.places) return Promise.resolve(window.google)
  if (!loadPromise) {
    loadPromise = new Promise((resolve) => {
      const script = document.createElement('script')
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places&language=${mapLanguageOf(readLang())}`
      script.async = true
      script.onload = () => resolve(window.google ?? null)
      script.onerror = () => resolve(null)
      document.head.appendChild(script)
    })
  }
  return loadPromise
}

function googlePredict(api: GoogleMapsApi, query: string): Promise<Place[]> {
  return new Promise((resolve) => {
    const service = new api.maps.places.AutocompleteService()
    service.getPlacePredictions(
      { input: query, componentRestrictions: { country: 'tw' } },
      (predictions) => {
        const hits = (predictions ?? []).slice(0, 6).map((item) =>
          rememberPlace({
            id: item.place_id,
            name: item.description.split(',')[0] ?? item.description,
            address: item.description,
            lat: 0,
            lng: 0,
          }),
        )
        resolve(hits)
      },
    )
  })
}

export async function fillGooglePlace(id: string): Promise<Place | null> {
  const api = await loadGoogleMaps()
  if (!api) return null
  return new Promise((resolve) => {
    const host = document.createElement('div')
    const service = new api.maps.places.PlacesService(host)
    service.getDetails({ placeId: id, fields: ['name', 'formatted_address', 'geometry'] }, (result) => {
      const loc = result?.geometry?.location
      if (!loc) {
        resolve(null)
        return
      }
      resolve(
        rememberPlace({
          id,
          name: result.name ?? 'Place',
          address: result.formatted_address ?? '',
          lat: loc.lat(),
          lng: loc.lng(),
        }),
      )
    })
  })
}

async function nominatimSearch(query: string): Promise<Place[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=tw&q=${encodeURIComponent(query)}`
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'Accept-Language': mapLanguageOf(readLang()) },
  })
  if (!response.ok) return []
  const rows = (await response.json()) as { place_id: number; display_name: string; lat: string; lon: string }[]
  return rows.map((row) =>
    rememberPlace({
      id: `osm-${row.place_id}`,
      name: row.display_name.split(',')[0]?.trim() ?? row.display_name,
      address: row.display_name,
      lat: Number(row.lat),
      lng: Number(row.lon),
    }),
  )
}

export async function searchAddresses(query: string): Promise<Place[]> {
  const local = searchLocal(query)
  const trimmed = query.trim()
  if (trimmed.length < 2) return local.slice(0, 8)
  const api = await loadGoogleMaps()
  if (api) {
    const googleHits = await googlePredict(api, trimmed)
    return [...googleHits, ...local].slice(0, 8)
  }
  try {
    const remote = await nominatimSearch(trimmed)
    return [...local, ...remote].slice(0, 8)
  } catch {
    return local.slice(0, 8)
  }
}
// 在地圖上選點：用座標反查地址（Google → Nominatim → 本地地點清單）。
// 查不到時用座標當名稱，照樣可以選。
const NEAR_LOCAL_KM = 0.12

function pinId(lat: number, lng: number): string {
  return `pin-${lat.toFixed(5)},${lng.toFixed(5)}`
}

// 地址的第一段當名稱（去掉國家與郵遞區號），完整地址當說明。
export function nameFromAddress(address: string): string {
  const cleaned = address.replace(/^台灣/, '').replace(/^\d{3,6}/, '').trim()
  return cleaned.split(/[,，]/)[0]?.trim() || address
}

async function googleReverse(lat: number, lng: number): Promise<Place | null> {
  const api = await loadGoogleMaps()
  const Geocoder = api?.maps.Geocoder
  if (!Geocoder) return null
  return new Promise((resolve) => {
    new Geocoder().geocode({ location: { lat, lng } }, (results, status) => {
      const address = status === 'OK' ? results?.[0]?.formatted_address : undefined
      resolve(address ? { id: pinId(lat, lng), name: nameFromAddress(address), address, lat, lng } : null)
    })
  })
}

async function nominatimReverse(lat: number, lng: number): Promise<Place | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=${lat}&lon=${lng}`
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'Accept-Language': mapLanguageOf(readLang()) },
  })
  if (!response.ok) return null
  const row = (await response.json()) as { name?: string; display_name?: string }
  if (!row.display_name) return null
  return { id: pinId(lat, lng), name: row.name || nameFromAddress(row.display_name), address: row.display_name, lat, lng }
}

function localNear(lat: number, lng: number): Place | null {
  const near = nearestPlace(lat, lng)
  return haversineKm(near, { lat, lng }) <= NEAR_LOCAL_KM ? near : null
}

// 每個服務最多等這麼久，超過就換下一個，畫面不會一直停在「正在查詢地址」。
const LOOKUP_TIMEOUT_MS = 4000

function withTimeout<T>(task: Promise<T | null>): Promise<T | null> {
  return Promise.race([
    task.catch(() => null),
    new Promise<null>((resolve) => globalThis.setTimeout(() => resolve(null), LOOKUP_TIMEOUT_MS)),
  ])
}

export async function reverseGeocode(lat: number, lng: number): Promise<Place> {
  // Google（有 key 而且有開 Geocoding API）→ 查不到或失敗再用 Nominatim。
  const hit = (await withTimeout(googleReverse(lat, lng))) ?? (await withTimeout(nominatimReverse(lat, lng)))
  if (hit) return rememberPlace(hit)
  const local = localNear(lat, lng)
  if (local) return local
  const coords = `${lat.toFixed(5)}, ${lng.toFixed(5)}`
  const name = pick(readLang(), 'Pinned location', '地圖上選的位置')
  return rememberPlace({ id: pinId(lat, lng), name, address: coords, lat, lng })
}
