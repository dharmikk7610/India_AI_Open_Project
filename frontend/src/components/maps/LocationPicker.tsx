import type L from 'leaflet'
import { LocateFixed } from 'lucide-react'
import { useState } from 'react'
import { Marker, useMap, useMapEvents } from 'react-leaflet'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DEFAULT_CENTER } from '@/constants/config'
import type { LatLng } from '@/types/geo'
import { BaseMap } from './BaseMap'
import { pin } from './icons'

export function LocationPicker({ value, onChange, className = 'h-64' }: {
  value: LatLng | null
  onChange: (position: LatLng) => void
  className?: string
}) {
  const [center] = useState(value ?? DEFAULT_CENTER)
  return (
    <div>
      <BaseMap center={center} label="Pick a location. Click the map to place the pin." className={className}>
        <ClickToPlace onChange={onChange} />
        {value && (
          <Marker position={value} icon={pin('home', 'brand')} draggable alt="Chosen location"
            eventHandlers={{ dragend: (e) => onChange(round((e.target as L.Marker).getLatLng())) }} />
        )}
        <LocateButton onChange={onChange} />
      </BaseMap>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {value ? `Pin at ${value.lat.toFixed(5)}, ${value.lng.toFixed(5)}. Drag it or click elsewhere to move it.` : 'Click the map to place the pin.'}
      </p>
    </div>
  )
}

const round = (p: LatLng): LatLng => ({ lat: Number(p.lat.toFixed(6)), lng: Number(wrapLng(p.lng).toFixed(6)) })
const wrapLng = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180

function ClickToPlace({ onChange }: { onChange: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onChange(round(e.latlng)) })
  return null
}

function LocateButton({ onChange }: { onChange: (p: LatLng) => void }) {
  const map = useMap()
  const [busy, setBusy] = useState(false)
  function locate() {
    if (!('geolocation' in navigator)) return void toast.error('This browser cannot share its location. Click the map instead.')
    setBusy(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const here = round({ lat: coords.latitude, lng: coords.longitude })
        map.setView(here, 16)
        onChange(here)
        setBusy(false)
      },
      () => {
        toast.error('Your location is not available. Click the map instead.')
        setBusy(false)
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    )
  }
  return (
    <div className="leaflet-top leaflet-right">
      <div className="leaflet-control">
        <Button type="button" size="sm" variant="outline" className="shadow" disabled={busy}
          onClick={(e) => { e.stopPropagation(); locate() }}>
          <LocateFixed /> {busy ? 'Locating…' : 'Use my location'}
        </Button>
      </div>
    </div>
  )
}
