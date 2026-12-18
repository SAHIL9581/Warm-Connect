import { useQuery } from '@tanstack/react-query'
import { ArrowRight, BedDouble, HandHeart, HeartHandshake, Megaphone, PackageCheck, Thermometer, Truck, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { KpiTile, WviBadge } from '../components/domain'
import { CityMap, WviLegend } from '../components/map/CityMap'
import { Card, ErrorState, Skeleton } from '../components/ui'
import { useCity } from '../hooks/useCity'
import { api } from '../lib/api'

const ROLE_CARDS = [
  { to: '/report', icon: Megaphone, title: 'Report a need', text: 'Seen people out in the cold? Speak or type in any language — 20 seconds.', cta: 'Report now' },
  { to: '/donate', icon: HandHeart, title: 'Donate items', text: 'Pledge exactly what is short tonight, then watch your blankets arrive.', cta: 'Pledge items' },
  { to: '/volunteer', icon: Truck, title: 'Volunteer tonight', text: 'Get a mission: what to pick up, where to go, in the best order.', cta: 'See missions' },
  { to: '/coordinate', icon: Users, title: 'Coordinate', text: 'The cold map, one-click allocation and the AI night brief.', cta: 'Open ops centre' },
]

export default function HomePage() {
  const zones = useQuery({ queryKey: ['zones'], queryFn: () => api.zones() })
  const needs = useQuery({ queryKey: ['needs', 'active'], queryFn: () => api.needs('open,assigned,partially_fulfilled') })
  const hubs = useQuery({ queryKey: ['hubs'], queryFn: api.hubs })
  const vols = useQuery({ queryKey: ['volunteers'], queryFn: api.volunteers })
  const impact = useQuery({ queryKey: ['impact'], queryFn: api.impact })
  const missions = useQuery({ queryKey: ['missions'], queryFn: () => api.missions() })

  const at = useCity()
  const z = (zones.data?.zones ?? []).filter(at.zone)
  const hubsIn = (hubs.data ?? []).filter(at.hub)
  const open = (needs.data ?? []).filter((n) => !n.duplicate_of && at.need(n))
  const coldest = z.length ? Math.min(...z.map((x) => x.tonight_min_feels_c)) : null
  const people = open.reduce((s, n) => s + n.people_count, 0)
  const blankets = hubsIn.reduce((s, h) => s + (h.stock.blanket ?? 0) + (h.stock.quilt ?? 0), 0)
  const busy = new Set((missions.data ?? []).filter((m) => ['assigned', 'accepted', 'in_progress'].includes(m.status)).map((m) => m.volunteer_id))
  const free = (vols.data ?? []).filter((v) => v.active && !busy.has(v.id) && at.volunteer(v)).length
  const top = [...z].sort((a, b) => b.wvi - a.wvi).slice(0, 5)

  return (
    <div className="space-y-8">
      <section className="grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:items-end">
        <div>
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-ember-100 px-3 py-1 text-sm font-semibold text-ember-800">
            <Thermometer className="size-4" aria-hidden />Tonight in {at.label} · {zones.data?.weather_source === 'live' ? 'live forecast' : zones.data ? 'forecast unavailable — estimate' : 'loading forecast'}
          </p>
          {zones.isLoading || needs.isLoading ? <Skeleton className="h-28 w-full" /> : (
            <h1 className="font-display text-4xl font-semibold leading-[1.1] tracking-tight text-balance sm:text-5xl">
              Tonight in {at.label}: {at.city ? 'feels like' : 'down to'} <span className="whitespace-nowrap text-ember-600">{coldest?.toFixed(0)} °C</span>.{' '}
              <span className="whitespace-nowrap">{people} people</span> still need help.
            </h1>
          )}
          <p className="mt-4 max-w-xl text-lg text-slate-600">
            WarmConnect scores every zone with a <Link to="/how-it-works" className="font-semibold text-ember-700 underline decoration-ember-200 underline-offset-4">Winter Vulnerability Index</Link>,
            turns voice notes in any language into verified needs, and routes the right blankets from the nearest hub with a volunteer.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <KpiTile label="Open requests" value={open.length} icon={<Megaphone className="size-5" />} tone="ember" />
          <KpiTile label="People waiting" value={people} icon={<Users className="size-5" />} tone="ember" />
          <KpiTile label="Blankets & quilts at hubs" value={blankets} icon={<BedDouble className="size-5" />} />
          <KpiTile label="Volunteers available" value={free} icon={<Truck className="size-5" />} />
          <div className="col-span-2">
            <KpiTile label="Items delivered (last 30 days)" value={impact.data?.items_total ?? 0} icon={<PackageCheck className="size-5" />} tone="green"
              sub={impact.data?.people_reached ? `${impact.data.people_reached} people reached` : undefined} />
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-2">
          {zones.isError ? <ErrorState error={zones.error} retry={zones.refetch} /> :
            <CityMap zones={z} needs={open} hubs={hubsIn} className="h-[440px]" />}
          <WviLegend />
        </div>
        <Card className="p-4">
          <h2 className="font-display text-lg font-semibold">Most vulnerable tonight</h2>
          <p className="mb-3 text-xs text-slate-500">Forecast feels-like × exposure × shelter gap × open requests × frailty</p>
          <ol className="space-y-2.5">
            {zones.isLoading && [1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}
            {top.map((zone, i) => (
              <li key={zone.id} className="flex items-start gap-3">
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-navy text-xs font-bold text-white">{i + 1}</span>
                <div className="min-w-0">
                  <p className="font-semibold leading-tight">{zone.name}{!at.city && <span className="font-normal text-slate-500"> · {zone.city}</span>}</p>
                  <WviBadge wvi={zone.wvi} level={zone.level} surge={zone.surge} />
                  <p className="mt-0.5 text-xs text-slate-500">{zone.drivers.slice(0, 2).join(' · ')}</p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </section>

      <section aria-labelledby="roles">
        <h2 id="roles" className="mb-4 font-display text-2xl font-semibold">How can you help tonight?</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ROLE_CARDS.map(({ to, icon: Icon, title, text, cta }) => (
            <Link key={to} to={to} className="group rounded-2xl">
              <Card className="flex h-full flex-col p-5 transition-all group-hover:-translate-y-0.5 group-hover:shadow-lg">
                <div className="mb-3 grid size-11 place-items-center rounded-xl bg-ember-100 text-ember-700"><Icon className="size-5" aria-hidden /></div>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-1 flex-1 text-sm text-slate-600">{text}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-ember-700">{cta}<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden /></span>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <section className="rounded-3xl bg-navy p-6 text-white sm:p-8">
        <div className="grid gap-6 md:grid-cols-3">
          {[
            ['Explainable priority', 'Every zone and request has a score you can read — forecast cold, exposure, shelter gap, open requests and frailty.'],
            ['Dignity by design', 'No names, faces or phone numbers of people in need. Reporter contact is optional and masked. Delivery photos show items only.'],
            ['Donor trust ledger', 'Each pledge is traced lot by lot from hub to delivery: "your 20 blankets → 14 delivered at Yamuna Pushta, 6 at hub".'],
          ].map(([t, d]) => (
            <div key={t}>
              <HeartHandshake className="mb-2 size-6 text-ember-200" aria-hidden />
              <h3 className="font-display text-lg font-semibold">{t}</h3>
              <p className="mt-1 text-sm text-slate-300">{d}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
