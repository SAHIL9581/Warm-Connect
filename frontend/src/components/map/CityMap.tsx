import L from 'leaflet'
import { useEffect, useMemo, type ReactNode } from 'react'
import { Circle, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet'
import { INDIA } from '../../hooks/useCity'
import { URGENCY_COLORS, WVI_COLORS, itemLabel } from '../../lib/format'
import type { Hub, Mission, Need, Zone } from '../../lib/types'
import { ROUTE_COLORS } from '../domain'

export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
export const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

// divIcons avoid Leaflet's default marker images (the usual Vite asset-path bug)
const needIcon = (n: Need) => L.divIcon({
  className: 'wc-marker', iconSize: [16, 16], iconAnchor: [8, 8],
  html: `<span class="${n.urgency === 'critical' ? 'wc-pulse' : ''}" style="display:block;width:16px;height:16px;border-radius:50%;background:${URGENCY_COLORS[n.urgency]};border:2.5px solid white;box-shadow:0 1px 4px rgb(0 0 0/.35)"></span>`,
})
export const hubIcon = L.divIcon({
  className: 'wc-marker', iconSize: [30, 30], iconAnchor: [15, 15],
  html: `<span style="display:grid;place-items:center;width:30px;height:30px;border-radius:9px;background:#1e293b;color:white;border:2px solid white;box-shadow:0 2px 6px rgb(0 0 0/.35)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-6h6v6"/></svg></span>`,
})
export const stopIcon = (n: number, color: string, done = false) => L.divIcon({
  className: 'wc-marker', iconSize: [26, 26], iconAnchor: [13, 13],
  html: `<span style="display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:${done ? '#16a34a' : color};color:white;font:700 12px Inter,sans-serif;border:2px solid white;box-shadow:0 1px 4px rgb(0 0 0/.35)">${done ? '✓' : n}</span>`,
})

export function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap()
  const key = points.map((p) => p.join(',')).join('|')
  useEffect(() => {
    if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 14 })
    else if (points.length === 1) map.setView(points[0], 14)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export interface Layers { zones: boolean; needs: boolean; hubs: boolean; routes: boolean }

export function CityMap({
  zones = [], needs = [], hubs = [], missions = [], layers = { zones: true, needs: true, hubs: true, routes: true },
  className = 'h-[420px]', fit = true, children,
}: {
  zones?: Zone[]; needs?: Need[]; hubs?: Hub[]; missions?: Mission[]; layers?: Layers; className?: string
  /** zoom to everything shown (a city, or all of India); pass false when a child sets the view */
  fit?: boolean; children?: ReactNode
}) {
  const missionColors = useMemo(() => new Map(missions.map((m, i) => [m.id, ROUTE_COLORS[i % ROUTE_COLORS.length]])), [missions])
  const active = missions.filter((m) => m.status !== 'completed')
  const pts: [number, number][] = [...zones, ...hubs].map((p) => [p.lat, p.lon])
  if (!pts.length) pts.push(...needs.map((n): [number, number] => [n.lat, n.lon]))
  return (
    <div className={`isolate overflow-hidden rounded-2xl ring-1 ring-navy/10 ${className}`} role="region" aria-label="Map of relief zones">
      <MapContainer center={[INDIA.lat, INDIA.lon]} zoom={5} scrollWheelZoom={false} className="h-full w-full">
        <TileLayer url={TILE_URL} attribution={TILE_ATTR} />
        {fit && <FitBounds points={pts} />}
        {layers.zones && zones.map((z) => (
          <Circle key={z.id} center={[z.lat, z.lon]} radius={350 + z.unsheltered_est * 1.1}
            pathOptions={{ color: WVI_COLORS[z.level ?? 'watch'], fillColor: WVI_COLORS[z.level ?? 'watch'], fillOpacity: 0.28, weight: z.surge ? 3 : 1.5, dashArray: z.surge ? '6 4' : undefined }}>
            <Tooltip className="wc-tip" direction="top">
              <strong>{z.name}</strong><br />
              WVI <b>{z.wvi}</b> ({z.level}){z.surge ? ' · cold surge' : ''}<br />
              Feels like {z.tonight_min_feels_c?.toFixed(0)} °C tonight · {z.open_people} people waiting
            </Tooltip>
          </Circle>
        ))}
        {layers.routes && active.map((m) => (
          <Polyline key={m.id} positions={[[m.hub_lat, m.hub_lon], ...m.stops.map((s) => [s.lat, s.lon] as [number, number])]}
            pathOptions={{ color: missionColors.get(m.id), weight: 4, opacity: 0.85 }}>
            <Tooltip className="wc-tip" sticky>{m.volunteer_name} · {m.stops.length} stops · {m.total_km} km</Tooltip>
          </Polyline>
        ))}
        {layers.routes && active.flatMap((m) => m.stops.map((s) => (
          <Marker key={s.id} position={[s.lat, s.lon]} icon={stopIcon(s.seq, missionColors.get(m.id)!, s.status === 'delivered')} />
        )))}
        {layers.needs && needs.map((n) => (
          <Marker key={n.id} position={[n.lat, n.lon]} icon={needIcon(n)} alt={`${n.urgency} request near ${n.zone_name}`}>
            <Tooltip className="wc-tip" direction="top">
              <strong>{n.zone_name}</strong> · {n.urgency}<br />
              {n.people_count} people · {n.items.map((i) => `${i.qty} ${itemLabel(i.item).toLowerCase()}`).join(', ')}
            </Tooltip>
          </Marker>
        ))}
        {layers.hubs && hubs.map((h) => (
          <Marker key={h.id} position={[h.lat, h.lon]} icon={hubIcon} alt={h.name}>
            <Tooltip className="wc-tip" direction="top">
              <strong>{h.name}</strong><br />
              {h.stock.blanket ?? 0} blankets · {h.stock.warm_kit ?? 0} warm kits · {h.stock.quilt ?? 0} quilts
            </Tooltip>
          </Marker>
        ))}
        {children}
      </MapContainer>
    </div>
  )
}

export function WviLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
      {(['watch', 'elevated', 'high', 'critical'] as const).map((l) => (
        <span key={l} className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-full" style={{ background: WVI_COLORS[l] }} aria-hidden />
          {l[0].toUpperCase() + l.slice(1)} {l === 'watch' ? '0–29' : l === 'elevated' ? '30–54' : l === 'high' ? '55–74' : '75–100'}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-full border-2 border-dashed border-violet-600" aria-hidden />Cold surge</span>
    </div>
  )
}
