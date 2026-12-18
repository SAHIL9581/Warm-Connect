export type Urgency = 'critical' | 'high' | 'medium' | 'low'
export type WviLevel = 'watch' | 'elevated' | 'high' | 'critical'
export type Source = 'gemini' | 'rules'

export interface ItemQty { item: string; qty: number }
export interface NeedItem extends ItemQty { qty_fulfilled: number }
export interface LotRef { lot_id: string; pledge_id: string; qty: number }
export interface AllocItem extends ItemQty { lots: LotRef[]; delivered: number }

export interface Health {
  status: string; store: string; gemini_configured: boolean; weather_source: string
  notifier: string; storage: string; demo_mode: boolean; coordinator_key_hint: string | null
  disclaimer: string; time: string
}

export interface CatalogItem { id: string; label_en: string; label_hi: string; volume: number }
export interface Vehicle { id: string; capacity: number; speed_kmh: number }
export interface Catalog { items: CatalogItem[]; vehicles: Vehicle[] }

export interface Zone {
  id: string; name: string; city: string; lat: number; lon: number; radius_km: number; landmarks: string[]
  unsheltered_est: number; shelter_capacity: number; elderly_child_share: number; notes: string
  wvi: number; level: WviLevel; components: Record<string, number>; drivers: string[]
  tonight_min_feels_c: number; tonight_min_temp_c: number; max_wind_kmh: number
  open_people: number; delta: number; surge: boolean
}
export interface ZonesResponse { generated_at: string; weather_source: string; zones: Zone[] }

export interface Hub {
  id: string; name: string; city: string; lat: number; lon: number; address: string; open_hours: string
  stock: Record<string, number>
}

export interface Need {
  id: string; created_at: string; lat: number; lon: number; zone_id: string; zone_name: string
  location_text: string; people_count: number; children_count: number; elderly_count: number
  items: NeedItem[]; urgency: Urgency; notes: string; raw_text?: string; language: string
  source: string; reporter_contact_masked?: string | null
  status: 'open' | 'assigned' | 'partially_fulfilled' | 'fulfilled' | 'cancelled'
  priority: number; duplicate_of: string | null; safety_flags: string[]
}

export interface Extraction {
  is_relief_request: boolean; people_count: number; children_count: number; elderly_count: number
  items: ItemQty[]; urgency: Urgency; urgency_reason: string; location_text: string
  landmark_guess: string; notes_en: string; language_detected: string; missing_info: string[]
  safety_flags: string[]; confidence: number
}
export interface ParseResponse {
  extraction: Extraction; suggested_zone: { id: string; name: string } | null
  suggested_lat: number | null; suggested_lon: number | null; source: Source
}

export interface DuplicateCandidate {
  id: string; distance_m: number; hours_ago: number; people_count: number; items: ItemQty[]
  location_text: string; urgency: Urgency
}

export interface Volunteer {
  id: string; name: string; lat: number; lon: number; vehicle: string
  available_from: string; available_to: string; languages: string[]; active: boolean
}

export interface Stop {
  id: string; seq: number; need_id: string; lat: number; lon: number; label: string; zone_id: string
  people_count: number; items: AllocItem[]; status: 'pending' | 'delivered' | 'skipped'
  delivered_at: string | null; photo_key: string | null; photo_url?: string | null; note: string
}

export interface Mission {
  id: string; created_at: string; volunteer_id: string; volunteer_name: string; vehicle: string
  hub_id: string; hub_name: string; hub_lat: number; hub_lon: number
  status: 'proposed' | 'assigned' | 'accepted' | 'in_progress' | 'completed'
  load: AllocItem[]; stops: Stop[]; total_km: number; est_minutes: number
  volume_used: number; capacity: number
}

export interface Unmet { need_id: string; zone_name: string; item: string; qty: number; reason: string }
export interface AllocationSummary {
  needs_considered: number; needs_covered: number; people_covered: number
  items_allocated: Record<string, number>; missions: number; total_km: number
  unmet_count: number; unmet_reasons: Record<string, number>
  critical_zone_coverage: number | null; duplicates_awaiting_review: number
}
export interface AllocationResult {
  missions: Mission[]; unmet: Unmet[]; summary: AllocationSummary; committed: boolean
}

export interface LedgerEvent {
  id: string; pledge_id: string; t: string
  kind: 'pledged' | 'received' | 'allocated' | 'delivered' | 'returned'
  item: string; qty: number; zone_name: string | null; hub_name: string | null; mission_id: string | null
}
export interface PledgeTotals {
  pledged: number; received: number; delivered: number; in_transit: number; at_hub: number
  awaiting_dropoff: number
  by_item: Record<string, Omit<PledgeTotals, 'by_item'>>
}
export interface Pledge {
  id: string; created_at: string; donor_display_name: string; hub_id: string; items: ItemQty[]
  status: 'pledged' | 'received' | 'partially_distributed' | 'distributed'; hub_name?: string
}
export interface PledgeView {
  pledge: Pledge; hub: Omit<Hub, 'stock'> | null; events: LedgerEvent[]; totals: PledgeTotals
  zones_reached: string[]
}

export interface ZoneCall { zone_id: string; zone_name: string; why: string; recommended_items: string[] }
export interface NightBrief {
  headline: string; situation: string; priority_zones: ZoneCall[]; stock_warnings: string[]
  volunteer_plan: string; safety_reminders: string[]; language: string; source: Source; generated_at: string
}
export interface MissionBrief {
  greeting: string; summary: string; pickup_checklist: string[]; stop_notes: string[]; safety: string[]
  language: string; source: Source
}

export interface Impact {
  people_reached: number; items_delivered: Record<string, number>; items_total: number
  deliveries: number; missions_completed: number; missions_active: number; km_driven: number
  critical_zone_coverage: number | null; by_hour: { hour: string; items: number }[]
  feed: { t: string; text: string; zone_name: string; items: ItemQty[] }[]
}

export interface OutboxMsg { t: string; audience: string; subject: string; message: string }
