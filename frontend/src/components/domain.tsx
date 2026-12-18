import {
  AlertTriangle, Bot, CheckCircle2, Clock, Flame, MapPin, Minus, PackageCheck, Plus, Route, ShieldCheck,
  Sparkles, Truck, Undo2, Users, Warehouse,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ITEM_IDS, ITEM_LABELS, URGENCY_COLORS, VEHICLE_EMOJI, WVI_COLORS, ago, dateTimeIST, itemLabel, pct, timeIST } from '../lib/format'
import type { AllocationResult, ItemQty, LedgerEvent, Mission, Need, NightBrief, Source, Urgency, WviLevel } from '../lib/types'
import { Badge, Card, cx } from './ui'

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <path fill="#ea580c" d="M32 57S6 41.5 6 23.5C6 14.4 13 8 21 8c5 0 8.7 2.5 11 6 2.3-3.5 6-6 11-6 8 0 15 6.4 15 15.5C58 41.5 32 57 32 57z" />
      <path fill="#fde68a" d="M32 47c-6 0-10-4.2-10-9.6 0-5.5 4.6-8.2 6.4-13.4.4-1.2 2-1.3 2.6-.2 1 1.9 1.6 3.9 1.6 5.6 1.8-1.3 2.8-3.1 3.2-4.6.3-1.1 1.8-1.4 2.5-.4C40.6 27.6 42 31.6 42 37.4 42 42.8 38 47 32 47z" />
      <path fill="#ea580c" d="M32 44c-2.8 0-4.6-1.9-4.6-4.4 0-2.8 2.3-4.4 3.4-7 .3-.7 1.2-.7 1.5 0 .6 1.5 1.1 2.6 2.3 3.6.9.8 1.9 1.9 1.9 3.6 0 2.4-1.8 4.2-4.5 4.2z" />
    </svg>
  )
}

const LEVEL_LABEL: Record<WviLevel, string> = { watch: 'Watch', elevated: 'Elevated', high: 'High', critical: 'Critical' }

export function WviBadge({ wvi, level, surge }: { wvi: number; level: WviLevel; surge?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Badge color={WVI_COLORS[level]}>
        <span className="tabular-nums">WVI {wvi}</span> · {LEVEL_LABEL[level]}
      </Badge>
      {surge && <Badge color="#7c3aed"><Flame className="size-3" aria-hidden />Surge</Badge>}
    </span>
  )
}

const URG_LABEL: Record<Urgency, string> = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' }
export function UrgencyBadge({ urgency }: { urgency: Urgency }) {
  return (
    <Badge color={URGENCY_COLORS[urgency]}>
      {urgency === 'critical' ? <AlertTriangle className="size-3" aria-hidden /> : <Clock className="size-3" aria-hidden />}
      {URG_LABEL[urgency]}
    </Badge>
  )
}

export function SourceBadge({ source }: { source: Source }) {
  return source === 'gemini'
    ? <Badge color="#7c3aed"><Sparkles className="size-3" aria-hidden />Gemini AI</Badge>
    : <Badge color="#475569"><Bot className="size-3" aria-hidden />Rules fallback</Badge>
}

export function KpiTile({ label, value, icon, tone = 'navy', sub }: { label: string; value: ReactNode; icon: ReactNode; tone?: 'navy' | 'ember' | 'green'; sub?: string }) {
  const tones = { navy: 'bg-navy/5 text-navy', ember: 'bg-ember-100 text-ember-700', green: 'bg-green-100 text-green-700' }
  return (
    <Card className="flex items-center gap-3 p-4">
      <div className={cx('grid size-11 shrink-0 place-items-center rounded-xl', tones[tone])}>{icon}</div>
      <div className="min-w-0">
        <div className="text-2xl font-bold tabular-nums leading-tight">{value}</div>
        <div className="truncate text-xs font-medium text-slate-500">{label}</div>
        {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
      </div>
    </Card>
  )
}

function Chip({ item, children, lang = 'en' }: { item: string; children?: ReactNode; lang?: 'en' | 'hi' }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-lg bg-ember-50 px-2 py-1 text-xs font-medium text-ember-800 ring-1 ring-ember-200">
      <span aria-hidden>{ITEM_LABELS[item]?.emoji}</span>
      {children}
      {itemLabel(item, lang)}
    </span>
  )
}

export function ItemChips({ items, lang = 'en', className }: { items: (ItemQty & { qty_fulfilled?: number })[]; lang?: 'en' | 'hi'; className?: string }) {
  return (
    <div className={cx('flex flex-wrap gap-1.5', className)}>
      {items.map((i) => (
        <Chip key={i.item} item={i.item} lang={lang}>
          <span className="font-bold tabular-nums">{i.qty_fulfilled ? `${i.qty_fulfilled}/${i.qty}` : i.qty}</span>
        </Chip>
      ))}
    </div>
  )
}

export function Stepper({ value, onChange, min = 0, max = 500, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="inline-flex items-center rounded-xl bg-white ring-1 ring-navy/15" role="group" aria-label={label}>
      <button type="button" className="grid size-11 place-items-center rounded-l-xl hover:bg-ember-50 disabled:opacity-30"
        onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Decrease ${label}`}><Minus className="size-4" /></button>
      <input type="number" inputMode="numeric" value={value} min={min} max={max} aria-label={label}
        onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || 0)))}
        className="w-12 border-0 bg-transparent text-center text-base font-bold tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
      <button type="button" className="grid size-11 place-items-center rounded-r-xl hover:bg-ember-50 disabled:opacity-30"
        onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`Increase ${label}`}><Plus className="size-4" /></button>
    </div>
  )
}

/** Quantity editor over the catalog; items with qty 0 are dropped by toItems. */
export function ItemQtyEditor({ value, onChange, lang = 'en', only }: { value: Record<string, number>; onChange: (v: Record<string, number>) => void; lang?: 'en' | 'hi'; only?: string[] }) {
  const ids = only ?? ITEM_IDS
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {ids.map((id) => (
        <li key={id} className={cx('flex items-center justify-between gap-2 rounded-xl p-2 pl-3 ring-1',
          value[id] ? 'bg-ember-50 ring-ember-200' : 'bg-white ring-navy/10')}>
          <span className="text-sm font-medium"><span aria-hidden className="mr-1.5">{ITEM_LABELS[id].emoji}</span>{itemLabel(id, lang)}</span>
          <Stepper value={value[id] ?? 0} onChange={(n) => onChange({ ...value, [id]: n })} max={1000} label={itemLabel(id, 'en')} />
        </li>
      ))}
    </ul>
  )
}

export const toItems = (v: Record<string, number>): ItemQty[] =>
  Object.entries(v).filter(([, q]) => q > 0).map(([item, qty]) => ({ item, qty }))

const STATUS_COLORS: Record<string, string> = {
  open: '#ea580c', assigned: '#2563eb', partially_fulfilled: '#d97706', fulfilled: '#16a34a', cancelled: '#64748b',
  proposed: '#64748b', accepted: '#7c3aed', in_progress: '#2563eb', completed: '#16a34a',
  pending: '#64748b', delivered: '#16a34a', skipped: '#d97706',
  pledged: '#64748b', received: '#2563eb', partially_distributed: '#d97706', distributed: '#16a34a',
}
export function StatusChip({ status }: { status: string }) {
  return <Badge color={STATUS_COLORS[status] ?? '#64748b'}>{status.replace(/_/g, ' ')}</Badge>
}

export function NeedCard({ need, actions, compact }: { need: Need; actions?: ReactNode; compact?: boolean }) {
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center gap-2">
        <UrgencyBadge urgency={need.urgency} />
        <StatusChip status={need.status} />
        {need.duplicate_of && <Badge color="#7c3aed">Possible duplicate of {need.duplicate_of}</Badge>}
        <span className="ml-auto text-xs tabular-nums text-slate-500">priority {need.priority.toFixed(2)}</span>
      </div>
      <p className="mt-2 font-semibold">
        <MapPin className="mr-1 inline size-4 text-ember-600" aria-hidden />{need.zone_name}
        {need.location_text && <span className="font-normal text-slate-600"> — {need.location_text}</span>}
      </p>
      <p className="mt-1 text-sm text-slate-600">
        <Users className="mr-1 inline size-4" aria-hidden />{need.people_count} people
        {need.children_count > 0 && ` · ${need.children_count} ${need.children_count === 1 ? 'child' : 'children'}`}
        {need.elderly_count > 0 && ` · ${need.elderly_count} elderly`} · {ago(need.created_at)}
      </p>
      <ItemChips items={need.items} className="mt-2" />
      {!compact && need.notes && <p className="mt-2 text-sm text-slate-500">{need.notes}</p>}
      {!compact && need.reporter_contact_masked && <p className="mt-1 text-xs text-slate-400">Reporter: {need.reporter_contact_masked}</p>}
      {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
    </Card>
  )
}

export function MissionCard({ m, to }: { m: Mission; to: string }) {
  const done = m.stops.filter((s) => s.status !== 'pending').length
  return (
    <Link to={to} className="block rounded-2xl">
      <Card className="p-4 transition-shadow hover:shadow-lg">
        <div className="flex items-center gap-2">
          <span className="text-2xl" aria-hidden>{VEHICLE_EMOJI[m.vehicle]}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{m.volunteer_name} <span className="font-normal text-slate-500">· {m.hub_name}</span></p>
            <p className="text-sm text-slate-500">{m.stops.length} {m.stops.length === 1 ? 'stop' : 'stops'} · {m.total_km} km · ~{m.est_minutes} min</p>
          </div>
          <StatusChip status={m.status} />
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-navy/5" role="progressbar" aria-valuenow={done} aria-valuemax={m.stops.length} aria-label="Stops done">
          <div className="h-full bg-green-600" style={{ width: `${(done / m.stops.length) * 100}%` }} />
        </div>
      </Card>
    </Link>
  )
}

const EVENT_META: Record<LedgerEvent['kind'], { icon: ReactNode; color: string; verb: string }> = {
  pledged: { icon: <Sparkles className="size-4" />, color: '#64748b', verb: 'pledged for' },
  received: { icon: <Warehouse className="size-4" />, color: '#2563eb', verb: 'received at' },
  allocated: { icon: <Truck className="size-4" />, color: '#7c3aed', verb: 'out for delivery to' },
  delivered: { icon: <PackageCheck className="size-4" />, color: '#16a34a', verb: 'delivered near' },
  returned: { icon: <Undo2 className="size-4" />, color: '#d97706', verb: 'returned to' },
}

export function LedgerTimeline({ events }: { events: LedgerEvent[] }) {
  const sorted = [...events].sort((a, b) => b.t.localeCompare(a.t))
  return (
    <ol className="relative ml-3 border-l-2 border-navy/10">
      {sorted.map((e) => {
        const meta = EVENT_META[e.kind]
        const place = e.kind === 'delivered' || e.kind === 'allocated' ? e.zone_name : e.hub_name
        return (
          <li key={e.id} className="relative mb-4 ml-6">
            <span className="absolute -left-[37px] grid size-7 place-items-center rounded-full bg-white" style={{ color: meta.color, boxShadow: `0 0 0 2px ${meta.color}` }}>
              {meta.icon}
            </span>
            <p className="text-sm">
              <span className="font-bold tabular-nums">{e.qty} {itemLabel(e.item).toLowerCase()}</span>{' '}
              <span style={{ color: meta.color }} className="font-semibold">{meta.verb}</span>
              {place && <> <span className="font-semibold">{place}</span></>}
            </p>
            <p className="text-xs text-slate-500">{dateTimeIST(e.t)} IST</p>
          </li>
        )
      })}
    </ol>
  )
}

export function NightBriefCard({ brief }: { brief: NightBrief }) {
  return (
    <div className="space-y-4" lang={brief.language}>
      <div className="flex flex-wrap items-center gap-2">
        <SourceBadge source={brief.source} />
        <span className="text-xs text-slate-500">Generated {timeIST(brief.generated_at)} IST</span>
      </div>
      <h3 className="font-display text-xl font-semibold leading-snug">{brief.headline}</h3>
      <p className="text-sm leading-relaxed text-slate-700">{brief.situation}</p>
      <div>
        <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Priority zones</h4>
        <ol className="space-y-2">
          {brief.priority_zones.map((z, i) => (
            <li key={z.zone_id + i} className="rounded-xl bg-ember-50 p-3 ring-1 ring-ember-100">
              <p className="font-semibold">{i + 1}. {z.zone_name}</p>
              <p className="text-sm text-slate-700">{z.why}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {z.recommended_items.filter((r) => ITEM_LABELS[r]).map((r) => <Chip key={r} item={r} lang={brief.language === 'hi' ? 'hi' : 'en'} />)}
              </div>
            </li>
          ))}
        </ol>
      </div>
      {brief.stock_warnings.length > 0 && (
        <div className="rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200">
          <h4 className="mb-1 flex items-center gap-1.5 text-sm font-bold text-amber-900"><AlertTriangle className="size-4" aria-hidden />Stock warnings</h4>
          <ul className="list-disc pl-5 text-sm text-amber-900">{brief.stock_warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}
      <div className="rounded-xl bg-navy/5 p-3">
        <h4 className="mb-1 flex items-center gap-1.5 text-sm font-bold"><Route className="size-4" aria-hidden />Volunteer plan</h4>
        <p className="text-sm">{brief.volunteer_plan}</p>
      </div>
      <div>
        <h4 className="mb-1 flex items-center gap-1.5 text-sm font-bold"><ShieldCheck className="size-4 text-green-700" aria-hidden />Safety</h4>
        <ul className="space-y-1 text-sm text-slate-700">{brief.safety_reminders.map((s) => <li key={s} className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-600" aria-hidden />{s}</li>)}</ul>
      </div>
    </div>
  )
}

export const ROUTE_COLORS = ['#ea580c', '#2563eb', '#16a34a', '#7c3aed', '#db2777', '#0891b2', '#ca8a04', '#475569']

export function AllocationPreview({ result }: { result: AllocationResult }) {
  const s = result.summary
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {([
          ['Needs covered', `${s.needs_covered}/${s.needs_considered}`],
          ['People covered', s.people_covered],
          ['Missions', s.missions],
          ['Total km', s.total_km],
          ['Critical-zone coverage', pct(s.critical_zone_coverage)],
          ['Unmet lines', s.unmet_count],
        ] as const).map(([k, v]) => (
          <div key={k} className="rounded-xl bg-navy/5 p-3">
            <div className="text-lg font-bold tabular-nums">{v}</div>
            <div className="text-xs text-slate-500">{k}</div>
          </div>
        ))}
      </div>
      {s.duplicates_awaiting_review > 0 && (
        <p className="rounded-xl bg-violet-50 p-3 text-sm text-violet-900 ring-1 ring-violet-200">
          {s.duplicates_awaiting_review} possible duplicate request(s) are held back until you review them in the Needs tab.
        </p>
      )}
      <ItemChips items={Object.entries(s.items_allocated).map(([item, qty]) => ({ item, qty }))} />
      <ul className="space-y-3">
        {result.missions.map((m, i) => (
          <li key={m.id} className="rounded-xl p-3 ring-1 ring-navy/10">
            <div className="flex flex-wrap items-center gap-2">
              <span className="size-3 shrink-0 rounded-full" style={{ background: ROUTE_COLORS[i % ROUTE_COLORS.length] }} title="Route colour on map" aria-hidden />
              <span aria-hidden>{VEHICLE_EMOJI[m.vehicle]}</span>
              <span className="font-semibold">{m.volunteer_name}</span>
              <span className="text-sm text-slate-500">from {m.hub_name}</span>
              <span className="ml-auto text-xs tabular-nums text-slate-500">{m.total_km} km · ~{m.est_minutes} min · load {m.volume_used}/{m.capacity}</span>
            </div>
            <ol className="mt-2 space-y-1 text-sm">
              {m.stops.map((st) => (
                <li key={st.id} className="flex gap-2">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-navy text-[11px] font-bold text-white">{st.seq}</span>
                  <span className="min-w-0"><span className="font-medium">{st.label.split(' — ')[0]}</span>
                    <span className="text-slate-500"> · {st.items.map((a) => `${a.qty} ${itemLabel(a.item).toLowerCase()}`).join(', ')}</span></span>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ul>
      {result.unmet.length > 0 && (
        <div className="rounded-xl bg-red-50 p-3 ring-1 ring-red-200">
          <h4 className="mb-1 text-sm font-bold text-red-900">Unmet tonight</h4>
          <ul className="space-y-0.5 text-sm text-red-900">
            {result.unmet.map((u, i) => (
              <li key={i}>{u.qty} {itemLabel(u.item).toLowerCase()} · {u.zone_name} — {u.reason === 'no_stock' ? 'no stock at nearby hubs' : u.reason === 'no_hub_nearby' ? 'no hub within 50 km — open one here' : 'no free volunteer nearby'}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
