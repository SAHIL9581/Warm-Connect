import L from 'leaflet'
import { LocateFixed } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { TILE_ATTR, TILE_URL } from './CityMap'

const pinIcon = L.divIcon({
  className: 'wc-marker', iconSize: [34, 44], iconAnchor: [17, 42],
  html: `<svg width="34" height="44" viewBox="0 0 34 44"><path d="M17 43s15-14.6 15-26A15 15 0 0 0 2 17c0 11.4 15 26 15 26z" fill="#ea580c" stroke="white" stroke-width="2.5"/><circle cx="17" cy="17" r="5.5" fill="white"/></svg>`,
})

function Recenter({ lat, lon }: { lat: number; lon: number }) {
  const map = useMap()
  useEffect(() => { map.setView([lat, lon], Math.max(map.getZoom(), 14)) }, [lat, lon, map])
  return null
}

function ClickToMove({ onChange }: { onChange: (lat: number, lon: number) => void }) {
  useMapEvents({ click: (e) => onChange(e.latlng.lat, e.latlng.lng) })
  return null
}

/** Draggable pin; tap anywhere on the map to move it too (easier with gloves). Works anywhere in India. */
export function PinPicker({ lat, lon, onChange, center, className = 'h-72', zoom = 14 }: {
  lat: number; lon: number; onChange: (lat: number, lon: number) => void; center?: { lat: number; lon: number }; className?: string
  /** start wider (e.g. 5 for all of India) when the location is not known yet */
  zoom?: number
}) {
  const [here, setHere] = useState<{ lat: number; lon: number } | null>(null)
  const [locating, setLocating] = useState(false)
  const locate = () => {
    setLocating(true)
    navigator.geolocation?.getCurrentPosition(
      (p) => { setLocating(false); setHere({ lat: p.coords.latitude, lon: p.coords.longitude }); onChange(p.coords.latitude, p.coords.longitude) },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 10_000 },
    )
  }
  const handlers = useMemo(() => ({
    dragend: (e: L.LeafletEvent) => { const p = (e.target as L.Marker).getLatLng(); onChange(p.lat, p.lng) },
  }), [onChange])
  return (
    <div className={`relative overflow-hidden rounded-2xl ring-1 ring-navy/10 ${className}`}>
      {'geolocation' in navigator && (
        <button type="button" onClick={locate} disabled={locating}
          className="absolute right-2 top-2 z-[1000] inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-sm font-semibold text-navy shadow ring-1 ring-navy/10 hover:bg-paper">
          <LocateFixed className={`size-4 text-ember-600 ${locating ? 'animate-pulse' : ''}`} aria-hidden />{locating ? 'Locating…' : 'Use my location'}
        </button>
      )}
      <MapContainer center={[lat, lon]} zoom={zoom} className="h-full w-full">
        <TileLayer url={TILE_URL} attribution={TILE_ATTR} />
        {center && <Recenter lat={center.lat} lon={center.lon} />}
        {here && <Recenter lat={here.lat} lon={here.lon} />}
        <ClickToMove onChange={onChange} />
        <Marker position={[lat, lon]} draggable icon={pinIcon} eventHandlers={handlers} alt="Request location pin" />
      </MapContainer>
    </div>
  )
}
