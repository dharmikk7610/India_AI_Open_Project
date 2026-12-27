import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Marker, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import { DEFAULT_CENTER } from '@/constants/config'
import type { OrderListItem, Rider } from '@/types/api'
import type { LatLng } from '@/types/geo'
import { mainCluster } from '@/utils/geo'
import { BaseMap, FitTo } from './BaseMap'
import { pin, PIN_COLORS } from './icons'

export type Selection = { kind: 'rider' | 'order'; id: string } | null
type Located = Rider & { lat: number; lng: number }

export function riderTone(r: Rider): { color: keyof typeof PIN_COLORS; label: string } {
  if (r.availability_status === 'OFFLINE') return { color: 'muted', label: 'Offline' }
  if (r.availability_status === 'ON_BREAK') return { color: 'muted', label: 'Off duty' }
  return r.active_load >= r.capacity ? { color: 'info', label: 'At capacity' } : { color: 'success', label: 'Available' }
}

/** Orders sit at the restaurant until pickup and at their destination afterwards. */
const orderPoint = (o: OrderListItem) => o.status === 'PICKED_UP' ? { lat: o.delivery_lat, lng: o.delivery_lng } : { lat: o.restaurant_lat, lng: o.restaurant_lng }

/** Takes plain values only, so a refresh redraws just the markers whose rider or order really changed. */
const MapPin = memo(function MapPin({ kind, id, lat, lng, glyph, color, moving, size, z, label, onSelect }: {
  kind: 'rider' | 'order'
  id: string
  lat: number
  lng: number
  glyph: Parameters<typeof pin>[0]
  color: keyof typeof PIN_COLORS
  moving?: boolean
  size: number
  z: number
  label: string
  onSelect: (s: Selection) => void
}) {
  const handlers = useMemo(() => ({ click: () => onSelect({ kind, id }) }), [kind, id, onSelect])
  const position = useMemo(() => ({ lat, lng }), [lat, lng])
  return (
    <Marker position={position} icon={pin(glyph, color, { moving, size })} zIndexOffset={z} title={label} eventHandlers={handlers} />
  )
})

export function DispatchMap({ riders, orders, selection, onSelect, className }: {
  riders: Rider[]
  orders: OrderListItem[]
  selection: Selection
  /** Keep this function stable; every marker depends on it. */
  onSelect: (s: Selection) => void
  className?: string
}) {
  const located = useMemo(() => riders.filter((r): r is Located => r.lat !== null && r.lng !== null), [riders])
  const points = useMemo(() => mainCluster([...located, ...orders.map(orderPoint)]), [located, orders])
  const order = selection?.kind === 'order' ? orders.find((o) => o.id === selection.id) : undefined
  const rider = located.find((r) => r.id === (order ? order.rider_id : selection?.id))
  const focus = order ? [{ lat: order.restaurant_lat, lng: order.restaurant_lng }, { lat: order.delivery_lat, lng: order.delivery_lng }, ...(rider ? [rider] : [])] : rider ? [rider] : []
  return (
    <BaseMap center={DEFAULT_CENTER} zoom={13} label="Live dispatch map" className={className}>
      <Assignments riders={located} orders={orders} selection={selection} />
      <Pins riders={located} orders={orders} selection={selection} onSelect={onSelect} />
      {/* After the pins, which must already be listening when these move the map. */}
      <FitTo points={points} fitKey={points.length ? 'loaded' : 'empty'} left={covered().left} />
      <FollowSelection id={selection?.id} focus={focus} home={points} />
      {order && (
        <>
          <Marker position={{ lat: order.restaurant_lat, lng: order.restaurant_lng }} icon={pin('store', 'dark', { size: 40 })} zIndexOffset={900} title={`Restaurant ${order.restaurant_name}`}>
            <Tooltip direction="bottom" offset={[0, 20]} permanent>{order.restaurant_name}</Tooltip>
          </Marker>
          <Marker position={{ lat: order.delivery_lat, lng: order.delivery_lng }} icon={pin('home', 'success', { size: 40 })} zIndexOffset={900} title="Delivery destination">
            <Tooltip direction="bottom" offset={[0, 20]} permanent>{order.delivery_address ?? 'Destination'}</Tooltip>
          </Marker>
        </>
      )}
    </BaseMap>
  )
}

/** Width of the map hidden behind the floating panels, which exist on wide screens only. */
const covered = () => (window.innerWidth >= 1280 ? { left: 400, right: 432 } : { left: 48, right: 48 })
const corners = (points: LatLng[]) => points.map((p) => [p.lat, p.lng] as [number, number])

/** Frames a newly selected order or rider between the panels, and returns to the main area once a far-away one is closed. */
function FollowSelection({ id, focus, home }: { id: string | undefined; focus: LatLng[]; home: LatLng[] }) {
  const map = useMap()
  const before = useRef(id)
  useEffect(() => {
    const { left, right } = covered()
    if (focus.length === 1) map.panInside(focus[0], { paddingTopLeft: [left, 80], paddingBottomRight: [right, 80] })
    else if (focus.length) map.fitBounds(corners(focus), { paddingTopLeft: [left, 64], paddingBottomRight: [right, 96], maxZoom: 15 })
    else if (before.current && home.length && !home.some((p) => map.getBounds().contains(p))) map.fitBounds(corners(home), { paddingTopLeft: [left, 48], paddingBottomRight: [48, 64], maxZoom: 16 })
    before.current = id
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follows the selection, not every movement
  }, [id, map])
  return null
}

/** Draws only what is in or near the visible area, which keeps hundreds of riders cheap when zoomed in. */
function Pins({ riders, orders, selection, onSelect }: { riders: Located[]; orders: OrderListItem[]; selection: Selection; onSelect: (s: Selection) => void }) {
  const map = useMap()
  const [bounds, setBounds] = useState(() => map.getBounds().pad(0.3))
  // Must stay the same object: new handlers are swapped in after each render, and a move in between would be missed.
  useMapEvents(useMemo(() => ({ moveend: () => setBounds(map.getBounds().pad(0.3)) }), [map]))
  const visible = (p: LatLng, id: string) => id === selection?.id || bounds.contains(p)
  return (
    <>
      {riders.filter((r) => visible(r, r.id)).map((r) => {
        const { color, label } = riderTone(r)
        const chosen = selection?.id === r.id
        return <MapPin key={r.id} kind="rider" id={r.id} lat={r.lat} lng={r.lng} glyph="bike" color={color} moving size={chosen ? 44 : 30} z={chosen ? 1000 : 0}
          label={`${r.name}: ${label}, ${r.active_load} of ${r.capacity}`} onSelect={onSelect} />
      })}
      {orders.filter((o) => visible(orderPoint(o), o.id)).map((o) => {
        const { lat, lng } = orderPoint(o)
        const waiting = o.dispatch_status !== 'ASSIGNED'
        const color = o.dispatch_status === 'FAILED' ? 'brand' : waiting ? 'pending' : 'dark'
        return <MapPin key={o.id} kind="order" id={o.id} lat={lat} lng={lng} glyph={o.status === 'PICKED_UP' ? 'home' : 'box'} color={color} size={34} z={waiting ? 500 : 200}
          label={`${o.restaurant_name}: ${o.status === 'PICKED_UP' ? 'on the way' : waiting ? 'waiting for a rider' : 'rider assigned'}`} onSelect={onSelect} />
      })}
    </>
  )
}

function Assignments({ riders, orders, selection }: { riders: Located[]; orders: OrderListItem[]; selection: Selection }) {
  const byId = useMemo(() => new Map(riders.map((r) => [r.id, r])), [riders])
  return orders.map((o) => {
    const rider = o.rider_id ? byId.get(o.rider_id) : undefined
    const chosen = selection?.id === o.id || (!!rider && selection?.id === rider.id)
    const target = { lat: o.delivery_lat, lng: o.delivery_lng }
    const path = chosen
      ? [...(rider ? [rider] : []), ...(o.status === 'PICKED_UP' ? [] : [{ lat: o.restaurant_lat, lng: o.restaurant_lng }]), target]
      : rider ? [rider, orderPoint(o)] : []
    return path.length > 1 && <Polyline key={o.id} positions={path} interactive={false}
      pathOptions={{ color: chosen ? PIN_COLORS.brand : PIN_COLORS.info, weight: chosen ? 3 : 2, dashArray: '5 7', opacity: chosen ? 0.95 : 0.4 }} />
  })
}
