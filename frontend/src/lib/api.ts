import type {
  AllocationResult, Catalog, DuplicateCandidate, Health, Hub, Impact, ItemQty, Mission, MissionBrief, Need,
  NightBrief, OutboxMsg, ParseResponse, Pledge, PledgeView, Urgency, Volunteer, ZonesResponse,
} from './types'

export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/$/, '')
const KEY_STORAGE = 'wc_coordinator_key'

export const coordinatorKey = {
  get: () => sessionStorage.getItem(KEY_STORAGE) ?? '',
  set: (k: string) => sessionStorage.setItem(KEY_STORAGE, k),
  clear: () => sessionStorage.removeItem(KEY_STORAGE),
}

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export const absUrl = (u: string) => (u.startsWith('/') ? `${API_URL}${u}` : u)

async function req<T>(path: string, init: RequestInit & { json?: unknown; coordinator?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (init.json !== undefined) headers['content-type'] = 'application/json'
  const key = coordinatorKey.get()
  if (key) headers['x-coordinator-key'] = key
  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init, headers: { ...headers, ...(init.headers as Record<string, string>) },
      body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    })
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach the WarmConnect server. Check your connection and try again.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const e = data?.error
    throw new ApiError(res.status, e?.code ?? 'error', e?.message ?? `Request failed (${res.status})`)
  }
  return data as T
}

const post = <T>(path: string, json?: unknown) => req<T>(path, { method: 'POST', json: json ?? {} })

export interface NeedCreate {
  lat: number; lon: number; location_text: string; people_count: number; children_count: number
  elderly_count: number; items: ItemQty[]; urgency: Urgency; notes: string; raw_text: string
  language: string; source: 'text' | 'voice'; reporter_contact?: string; duplicate_of?: string
  safety_flags: string[]
}

export const api = {
  health: () => req<Health>('/api/health'),
  catalog: () => req<Catalog>('/api/catalog'),
  zones: (refresh = false) => req<ZonesResponse>(`/api/zones${refresh ? '?refresh=true' : ''}`),
  hubs: () => req<Hub[]>('/api/hubs'),
  needs: (status?: string) => req<Need[]>(`/api/needs${status ? `?status=${status}` : ''}`),
  parse: (text: string, source: 'text' | 'voice') => post<ParseResponse>('/api/needs/parse', { text, source }),
  checkDuplicate: (b: { lat: number; lon: number; items: ItemQty[]; people_count: number }) =>
    post<{ candidates: DuplicateCandidate[] }>('/api/needs/check-duplicate', b),
  createNeed: (b: NeedCreate) => post<Need>('/api/needs', b),
  mergeNeed: (id: string, target: string) => post<Need>(`/api/needs/${id}/merge-into/${target}`),
  patchNeed: (id: string, b: Partial<{ urgency: Urgency; status: 'cancelled' | 'open'; items: ItemQty[] }>,
    clearDuplicate = false) =>
    req<Need>(`/api/needs/${id}${clearDuplicate ? '?clear_duplicate=true' : ''}`, { method: 'PATCH', json: b }),
  createPledge: (b: { donor_display_name: string; donor_email?: string; hub_id: string; items: ItemQty[] }) =>
    post<PledgeView>('/api/pledges', b),
  pledges: () => req<Pledge[]>('/api/pledges'),
  pledge: (id: string) => req<PledgeView>(`/api/pledges/${id}`),
  receivePledge: (id: string) => post<PledgeView>(`/api/pledges/${id}/receive`),
  volunteers: () => req<Volunteer[]>('/api/volunteers'),
  signUp: (b: Omit<Volunteer, 'id' | 'active'> & { email?: string }) =>
    post<Volunteer & { email_subscription_pending: boolean }>('/api/volunteers', b),
  allocate: (dry_run: boolean) => post<AllocationResult>('/api/allocations/run', { dry_run }),
  missions: (q: { volunteer_id?: string; status?: string } = {}) =>
    req<Mission[]>(`/api/missions?${new URLSearchParams(Object.entries(q).filter(([, v]) => v) as string[][])}`),
  mission: (id: string) => req<Mission>(`/api/missions/${id}`),
  accept: (id: string) => post<Mission>(`/api/missions/${id}/accept`),
  deliver: (id: string, stop: string, b: { delivered: ItemQty[]; note: string; photo_key?: string; skipped?: boolean }) =>
    post<Mission>(`/api/missions/${id}/stops/${stop}/deliver`, b),
  complete: (id: string) => post<Mission>(`/api/missions/${id}/complete`),
  missionBrief: (id: string, lang: string) => req<MissionBrief>(`/api/missions/${id}/brief?lang=${lang}`),
  nightwatch: () => req<{ snapshot: unknown; brief: NightBrief | null }>('/api/nightwatch/latest'),
  runNightwatch: (lang: string) => post<{ summary: Record<string, unknown>; brief: NightBrief }>(`/api/nightwatch/run?lang=${lang}`),
  impact: () => req<Impact>('/api/impact'),
  outbox: () => req<OutboxMsg[]>('/api/outbox'),
  reset: () => post<Record<string, number>>('/api/demo/reset'),
  async uploadPhoto(file: File): Promise<string> {
    if (file.size > 5 * 1024 * 1024) throw new ApiError(413, 'too_large', 'Photo must be 5 MB or less.')
    const type = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ? file.type : null
    if (!type) throw new ApiError(400, 'bad_type', 'Use a JPEG, PNG or WebP photo.')
    const p = await post<{ url: string; key: string }>('/api/uploads/presign', { content_type: type })
    const res = await fetch(absUrl(p.url), { method: 'PUT', body: file, headers: { 'content-type': type } })
    if (!res.ok) throw new ApiError(res.status, 'upload_failed', 'Photo upload failed. You can deliver without it.')
    return p.key
  },
}
