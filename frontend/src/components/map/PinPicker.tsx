import L from 'leaflet'
import { useEffect, useMemo } from 'react'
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

/** Draggable pin; tap anywhere on the map to move it too (easier with gloves). */
export function PinPicker({ lat, lon, onChange, center, className = 'h-72' }: {
  lat: number; lon: number; onChange: (lat: number, lon: number) => void; center?: { lat: number; lon: number }; className?: string
}) {
  const handlers = useMemo(() => ({
    dragend: (e: L.LeafletEvent) => { const p = (e.target as L.Marker).getLatLng(); onChange(p.lat, p.lng) },
  }), [onChange])
  return (
    <div className={`overflow-hidden rounded-2xl ring-1 ring-navy/10 ${className}`}>
      <MapContainer center={[lat, lon]} zoom={14} className="h-full w-full">
        <TileLayer url={TILE_URL} attribution={TILE_ATTR} />
        {center && <Recenter lat={center.lat} lon={center.lon} />}
        <ClickToMove onChange={onChange} />
        <Marker position={[lat, lon]} draggable icon={pinIcon} eventHandlers={handlers} alt="Request location pin" />
      </MapContainer>
    </div>
  )
}
