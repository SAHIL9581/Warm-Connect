import { useQuery } from '@tanstack/react-query'
import { createContext, useContext, useMemo } from 'react'
import { api } from '../lib/api'
import { haversineKm } from '../lib/format'
import type { Hub, Need, Volunteer, Zone } from '../lib/types'

/** Selected city; '' means all of India. Persisted in localStorage `wc_city`. */
export const CityContext = createContext<{ city: string; setCity: (c: string) => void }>({ city: '', setCity: () => {} })
export const INDIA = { lat: 22.6, lon: 79.0 }

export function useCity() {
  const { city, setCity } = useContext(CityContext)
  const zones = useQuery({ queryKey: ['zones'], queryFn: () => api.zones() })
  const hubs = useQuery({ queryKey: ['hubs'], queryFn: api.hubs })

  return useMemo(() => {
    const zs = zones.data?.zones ?? []
    const zoneCity = new Map(zs.map((z) => [z.id, z.city]))
    const hubCity = new Map((hubs.data ?? []).map((h) => [h.id, h.city]))
    const cities = [...new Set(zs.map((z) => z.city).filter(Boolean))]
      .sort((a, b) => (a === 'Other areas' ? 1 : b === 'Other areas' ? -1 : a.localeCompare(b)))
    const ok = (c?: string) => !city || c === city
    const inCity = zs.filter((z) => ok(z.city))
    const centre = inCity.length && city
      ? { lat: inCity.reduce((s, z) => s + z.lat, 0) / inCity.length, lon: inCity.reduce((s, z) => s + z.lon, 0) / inCity.length }
      : null
    // volunteers have no city field: use the city of their nearest zone
    const nearestCity = (lat: number, lon: number) =>
      zs.reduce<Zone | null>((b, z) => (!b || haversineKm({ lat, lon }, z) < haversineKm({ lat, lon }, b) ? z : b), null)?.city
    return {
      city, setCity, cities, centre, label: city || 'India',
      zone: (z: Zone) => ok(z.city),
      hub: (h: Hub) => ok(h.city),
      need: (n: Need) => ok(zoneCity.get(n.zone_id)),
      /** missions and pledges: by their hub's city */
      byHub: (x: { hub_id: string }) => ok(hubCity.get(x.hub_id)),
      volunteer: (v: Volunteer) => ok(nearestCity(v.lat, v.lon)),
    }
  }, [city, setCity, zones.data, hubs.data])
}
