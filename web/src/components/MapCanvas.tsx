import { pick, useLang, type Lang } from '../i18n'
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import viaPinUrl from '../assets/via-pin.svg?url'
import { placeById } from '../geo'
import { cardRect, iconLayout, pickCardSide, pointAlongPath, sampleLine, type CardSide, type Pt, type Rect } from '../mapCards'
import type { Circle } from '../engine/corridor'
import type { LatLng, RouteStop } from '../types'
import { bookingStopPoint, walkFocusPoints, type WalkFocusEnd } from '../walkFocus'

type MapVariant = 'booking' | 'direct'

type MapCanvasProps = {
  stops: RouteStop[]
  polyline: LatLng[]
  taxi?: LatLng | null
  you?: LatLng | null
  interactive?: boolean
  variant?: MapVariant
  onPick?: (lat: number, lng: number) => void
  walkCircles?: { origin: Circle; dest: Circle }
  walkPolylines?: LatLng[][]
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

const PICKUP_CARD_ICO =
  '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden><path d="M5 14V9.2A2.2 2.2 0 0 1 7.2 7h9.6A2.2 2.2 0 0 1 19 9.2V14M5 14h14v2.2A1.8 1.8 0 0 1 17.2 18H6.8A1.8 1.8 0 0 1 5 16.2V14Z" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="8.2" cy="16.2" r="1.1" fill="currentColor"/><circle cx="15.8" cy="16.2" r="1.1" fill="currentColor"/><path d="M8 7V5.6A1.6 1.6 0 0 1 9.6 4h4.8A1.6 1.6 0 0 1 16 5.6V7" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>'

const DROPOFF_CARD_ICO =
  '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden><path d="M3.5 10.5 12 6l8.5 4.5L12 15 3.5 10.5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M7 12.4v4.1c1.6 1.1 3.2 1.6 5 1.6s3.4-.5 5-1.6v-4.1M12 15v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>'

function originCardIcon(kind: 'pickup' | 'dropoff', label: string, side: CardSide, lang: Lang): L.DivIcon {
  const role = kind === 'pickup' ? pick(lang, 'Pickup', '上車') : pick(lang, 'Dropoff', '下車')
  const ico = kind === 'pickup' ? PICKUP_CARD_ICO : DROPOFF_CARD_ICO
  const layout = iconLayout(side)
  return L.divIcon({
    className: 'pin pin-fixed',
    html: `<div class="direct-pin direct-pin-${side}"><div class="origin-dot origin-dot-${kind}"></div><div class="map-card"><i class="map-card-ico">${ico}</i><span class="map-card-copy"><em>${role}</em><b>${escapeHtml(label)}</b></span></div></div>`,
    iconSize: layout.size,
    iconAnchor: layout.anchor,
  })
}

function toPt(point: L.Point): Pt {
  return { x: point.x, y: point.y }
}

function lineContainerPts(map: L.Map, polyline: LatLng[]): Pt[] {
  return polyline.map((point) => toPt(map.latLngToContainerPoint([point.lat, point.lng])))
}

function peerToward(map: L.Map, stops: RouteStop[], item: RouteStop): Pt {
  const peer = stops.find((stop) => stop.id !== item.id)
  if (!peer) return { x: 0, y: 0 }
  const place = placeById(peer.placeId)
  return toPt(map.latLngToContainerPoint([place.lat, place.lng]))
}

function paintDirectStops(
  map: L.Map,
  layer: L.LayerGroup,
  stops: RouteStop[],
  polyline: LatLng[],
  lang: Lang,
): void {
  const mapSize = map.getSize()
  const size: Pt = { x: mapSize.x, y: mapSize.y }
  const origins = stops.filter((item) => item.kind === 'pickup' || item.kind === 'dropoff')
  const linePts = lineContainerPts(map, polyline)
  const dense = sampleLine(linePts)
  const blocked: Rect[] = [{ x: size.x - 48, y: size.y - 48, w: 42, h: 42 }]
  origins.forEach((item) => {
    const place = placeById(item.placeId)
    const dot = toPt(map.latLngToContainerPoint([place.lat, place.lng]))
    const fromStart = item.kind !== 'dropoff'
    const toward = linePts.length > 1 ? pointAlongPath(linePts, fromStart) : peerToward(map, origins, item)
    const side = pickCardSide(dot, toward, dense, size, blocked)
    blocked.push(cardRect(dot, side))
    L.marker([place.lat, place.lng], {
      icon: originCardIcon(item.kind === 'dropoff' ? 'dropoff' : 'pickup', place.name, side, lang),
      keyboard: false,
      pane: 'fixedLabels',
    }).addTo(layer)
  })
}

function bookingIcon(item: RouteStop): L.DivIcon {
  switch (item.kind) {
    case 'meet':
      return L.divIcon({
        className: 'pin pin-via',
        html: `<img class="via-pin" src="${viaPinUrl}" alt="" />`,
        iconSize: [16, 24],
        iconAnchor: [8, 24],
      })
    case 'pickup':
      return L.divIcon({
        className: 'pin',
        html: `<div class="origin-dot origin-dot-pickup">${orderLabel(item.order)}</div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      })
    case 'dropoff':
      return L.divIcon({
        className: 'pin',
        html: `<div class="origin-dot origin-dot-dropoff">${orderLabel(item.order)}</div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      })
    case 'walkStart':
      return L.divIcon({
        className: 'pin',
        html: '<div class="walk-dot walk-dot-start"></div>',
        iconSize: [14, 14],
        iconAnchor: [7, 7],
      })
    case 'walkEnd':
      return L.divIcon({
        className: 'pin',
        html: '<div class="walk-dot walk-dot-end"></div>',
        iconSize: [14, 14],
        iconAnchor: [7, 7],
      })
    case 'peerPickup':
      return peerDotIcon('pickup', item.order)
    case 'peerDropoff':
      return peerDotIcon('dropoff', item.order)
    default: {
      const _exhaustive: never = item.kind
      return _exhaustive
    }
  }
}

function peerDotIcon(kind: 'pickup' | 'dropoff', order?: number): L.DivIcon {
  return L.divIcon({
    className: 'pin',
    html: `<div class="peer-dot peer-dot-${kind}">${orderLabel(order)}</div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  })
}

function orderLabel(order?: number): string {
  return order == null ? '' : String(order)
}

function bookingWalks(stops: RouteStop[], polyline: LatLng[]): LatLng[][] {
  const start = stops.find((stop) => stop.kind === 'walkStart')
  const pickup = stops.find((stop) => stop.kind === 'pickup')
  const dropoff = stops.find((stop) => stop.kind === 'dropoff')
  const end = stops.find((stop) => stop.kind === 'walkEnd')
  const legs: LatLng[][] = []
  if (start && pickup) {
    legs.push([bookingStopPoint(start, polyline), bookingStopPoint(pickup, polyline)])
  }
  if (dropoff && end) {
    legs.push([bookingStopPoint(dropoff, polyline), bookingStopPoint(end, polyline)])
  }
  return legs
}

function fitMapTo(map: L.Map, points: LatLng[], maxZoom?: number): void {
  const size = map.getSize()
  if (size.x < 8 || size.y < 8) return
  const first = points[0]
  if (!first) return
  const bounds = L.latLngBounds([first.lat, first.lng], [first.lat, first.lng])
  points.forEach((point) => bounds.extend([point.lat, point.lng]))
  map.fitBounds(bounds, { padding: [56, 56], maxZoom })
}

function taxiIcon(): L.DivIcon {
  return L.divIcon({
    className: 'pin',
    html: '<div class="taxi-dot">T</div>',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  })
}

export function MapCanvas({
  stops,
  polyline,
  taxi,
  you,
  interactive = false,
  variant = 'direct',
  onPick,
  walkCircles,
  walkPolylines = [],
}: MapCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const { lang } = useLang()
  const mapRef = useRef<L.Map | null>(null)
  const lineRef = useRef<L.Polyline | null>(null)
  const casingRef = useRef<L.Polyline | null>(null)
  const taxiRef = useRef<L.Marker | null>(null)
  const youRef = useRef<L.CircleMarker | null>(null)
  const stopLayerRef = useRef<L.LayerGroup | null>(null)
  const walkLayerRef = useRef<L.LayerGroup | null>(null)
  const walkDashLayerRef = useRef<L.LayerGroup | null>(null)
  const onPickRef = useRef(onPick)
  const fitRef = useRef<() => void>(() => {})

  useEffect(() => {
    onPickRef.current = onPick
  }, [onPick])

  useEffect(() => {
    const host = hostRef.current
    if (!host || mapRef.current) return

    const map = L.map(host, {
      zoomControl: false,
      attributionControl: false,
      dragging: interactive,
      scrollWheelZoom: interactive,
      doubleClickZoom: interactive,
      touchZoom: interactive,
    })
    const light = variant === 'direct'
    L.tileLayer(
      light
        ? 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 19,
        subdomains: light ? 'abcd' : 'abc',
      },
    ).addTo(map)
    map.setView([24.8018, 120.9717], 14)
    if (!map.getPane('fixedLabels')) {
      const pane = map.createPane('fixedLabels')
      pane.style.zIndex = '650'
      pane.style.pointerEvents = 'none'
    }
    if (!map.getPane('walkCircles')) {
      const pane = map.createPane('walkCircles')
      pane.style.zIndex = '350'
      pane.style.pointerEvents = 'none'
    }
    mapRef.current = map
    stopLayerRef.current = L.layerGroup().addTo(map)
    walkLayerRef.current = L.layerGroup().addTo(map)
    walkDashLayerRef.current = L.layerGroup().addTo(map)
    const syncSize = () => {
      const parent = host.parentElement
      if (parent && host.clientHeight !== parent.clientHeight) {
        host.style.height = `${parent.clientHeight}px`
      }
      if (host.clientHeight < 8) return
      map.invalidateSize()
      window.requestAnimationFrame(() => fitRef.current())
    }
    const observer = new ResizeObserver(syncSize)
    observer.observe(host)
    if (host.parentElement) observer.observe(host.parentElement)
    const timer = window.setTimeout(syncSize, 80)
    map.on('click', (event: L.LeafletMouseEvent) => {
      onPickRef.current?.(event.latlng.lat, event.latlng.lng)
    })

    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
      map.remove()
      mapRef.current = null
      walkLayerRef.current = null
      walkDashLayerRef.current = null
    }
  }, [interactive, variant])

  useEffect(() => {
    const map = mapRef.current
    const layer = stopLayerRef.current
    if (!map || !layer) return
    if (lineRef.current) {
      lineRef.current.remove()
      lineRef.current = null
    }
    if (casingRef.current) {
      casingRef.current.remove()
      casingRef.current = null
    }
    if (polyline.length > 1) {
      const latlngs = polyline.map((point) => [point.lat, point.lng] as L.LatLngExpression)
      const weight = variant === 'direct' ? 4 : 5
      casingRef.current = L.polyline(latlngs, { color: '#FFFFFF', weight: weight + 3, opacity: 0.95 }).addTo(map)
      lineRef.current = L.polyline(latlngs, { color: '#1A73E8', weight, opacity: 1 }).addTo(map)
    }

    const dashes = variant === 'booking' ? bookingWalks(stops, polyline) : walkPolylines
    const dashLayer = walkDashLayerRef.current
    if (dashLayer) {
      dashLayer.clearLayers()
      dashes.forEach((leg) => {
        if (leg.length < 2) return
        L.polyline(
          leg.map((point) => [point.lat, point.lng] as L.LatLngExpression),
          { color: '#1A73E8', weight: 3, opacity: 0.9, dashArray: '6 8', interactive: false },
        ).addTo(dashLayer)
      })
    }

    const fitLine = () => {
      fitMapTo(map, [...polyline, ...dashes.flat()])
    }
    fitRef.current = fitLine
    fitLine()

    const paintStops = () => {
      layer.clearLayers()
      if (variant === 'direct') {
        paintDirectStops(map, layer, stops, polyline, lang)
        return
      }
      stops.forEach((item) => {
        const point = bookingStopPoint(item, polyline)
        L.marker([point.lat, point.lng], {
          icon: bookingIcon(item),
          keyboard: false,
        }).addTo(layer)
      })
    }

    paintStops()
    const timer = window.setTimeout(() => {
      map.invalidateSize()
      fitLine()
      paintStops()
    }, 120)
    return () => window.clearTimeout(timer)
  }, [lang, polyline, stops, variant, walkPolylines])

  useEffect(() => {
    const map = mapRef.current
    const layer = walkLayerRef.current
    if (!map || !layer) return
    layer.clearLayers()
    if (!walkCircles) return
    const rings: { circle: Circle; color: string }[] = [
      { circle: walkCircles.origin, color: '#1A73E8' },
      { circle: walkCircles.dest, color: '#E07A3D' },
    ]
    rings.forEach(({ circle, color }) => {
      L.circle([circle.lat, circle.lng], {
        radius: circle.radiusKm * 1000,
        color,
        weight: 2,
        fillColor: color,
        fillOpacity: 0.12,
        opacity: 0.7,
        interactive: false,
        pane: 'walkCircles',
      }).addTo(layer)
    })
  }, [walkCircles])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !taxi) return
    if (!taxiRef.current) {
      taxiRef.current = L.marker([taxi.lat, taxi.lng], { icon: taxiIcon() }).addTo(map)
    } else {
      taxiRef.current.setLatLng([taxi.lat, taxi.lng])
    }
  }, [taxi])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !you) return
    if (!youRef.current) {
      youRef.current = L.circleMarker([you.lat, you.lng], {
        radius: 8,
        color: '#12151A',
        fillColor: '#FFD000',
        fillOpacity: 1,
        weight: 2,
      }).addTo(map)
    } else {
      youRef.current.setLatLng([you.lat, you.lng])
    }
  }, [you])

  const zoomToWalk = (end: WalkFocusEnd) => {
    const map = mapRef.current
    if (!map) return
    const fit = () => fitMapTo(map, walkFocusPoints(stops, polyline, end), 18)
    fitRef.current = fit
    fit()
  }

  return (
    <>
      <div ref={hostRef} className="map-canvas" />
      {variant === 'direct' ? (
        <button type="button" className="map-locate" onClick={() => fitRef.current()} aria-label={pick(lang, 'Recenter', '回到中心')}>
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
      ) : (
        <div className="map-focus">
          <button type="button" className="map-focus-btn" onClick={() => zoomToWalk('pickup')}
            aria-label={pick(lang, 'Zoom to pickup', '放大上車點')}
          >
            <span className="origin-dot origin-dot-pickup" aria-hidden />
            {pick(lang, 'Pickup', '上車')}
          </button>
          <button
            type="button"
            className="map-focus-btn"
            onClick={() => zoomToWalk('dropoff')}
            aria-label={pick(lang, 'Zoom to dropoff', '放大下車點')}
          >
            <span className="origin-dot origin-dot-dropoff" aria-hidden />
            {pick(lang, 'Dropoff', '下車')}
          </button>
        </div>
      )}
    </>
  )
}
