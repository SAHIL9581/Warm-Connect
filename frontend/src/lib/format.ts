import type { Urgency, WviLevel } from './types'

export const ITEM_LABELS: Record<string, { en: string; hi: string; emoji: string }> = {
  blanket: { en: 'Blanket', hi: 'कंबल', emoji: '🛏️' },
  quilt: { en: 'Quilt (razai)', hi: 'रज़ाई', emoji: '🧺' },
  jacket: { en: 'Jacket / sweater', hi: 'जैकेट-स्वेटर', emoji: '🧥' },
  thermal: { en: 'Thermal wear', hi: 'थर्मल', emoji: '🩱' },
  warm_kit: { en: 'Cap + socks + gloves', hi: 'टोपी-मोज़े-दस्ताने', emoji: '🧤' },
  child_kit: { en: 'Child winter kit', hi: 'बच्चों की किट', emoji: '🧸' },
  hot_meal: { en: 'Hot meal', hi: 'गरम खाना', emoji: '🍲' },
  tarpaulin: { en: 'Tarpaulin', hi: 'तिरपाल', emoji: '⛺' },
}
export const ITEM_IDS = Object.keys(ITEM_LABELS)

export const itemLabel = (id: string, lang: 'en' | 'hi' = 'en') => ITEM_LABELS[id]?.[lang] ?? id

export const WVI_COLORS: Record<WviLevel, string> = {
  watch: '#3b82f6', elevated: '#f59e0b', high: '#f97316', critical: '#dc2626',
}
export const URGENCY_COLORS: Record<Urgency, string> = {
  critical: '#dc2626', high: '#ea580c', medium: '#d97706', low: '#2563eb',
}
export const VEHICLE_EMOJI: Record<string, string> = { bike: '🏍️', auto: '🛺', car: '🚗', van: '🚐' }

const IST = 'Asia/Kolkata'
export const timeIST = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: IST })
export const dateTimeIST = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: IST })

export function ago(iso: string): string {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`
}

export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = (d: number) => (d * Math.PI) / 180
  const dLat = r(b.lat - a.lat), dLon = r(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

export const pct = (x: number | null | undefined) => (x == null ? '—' : `${Math.round(x * 100)}%`)
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
export const DELHI = { lat: 28.635, lon: 77.2 }
