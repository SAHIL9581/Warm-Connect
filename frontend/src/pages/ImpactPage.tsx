import { useQuery } from '@tanstack/react-query'
import { MapPin, PackageCheck, Route, ShieldCheck, Truck, Users } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ItemChips, KpiTile } from '../components/domain'
import { Card, EmptyState, ErrorState, Skeleton } from '../components/ui'
import { api } from '../lib/api'
import { ago, pct } from '../lib/format'

export default function ImpactPage() {
  const q = useQuery({ queryKey: ['impact'], queryFn: api.impact, refetchInterval: 15_000 })
  if (q.isLoading) return <div className="space-y-4"><Skeleton className="h-12 w-1/2" /><Skeleton className="h-64" /></div>
  if (q.isError) return <ErrorState error={q.error} retry={q.refetch} />
  const d = q.data!
  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">Warmth delivered</h1>
        <p className="mt-2 text-slate-600">Public, anonymised totals. Zone names and times only — never people's names, faces or exact locations.</p>
      </header>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiTile label="People reached" value={d.people_reached} icon={<Users className="size-5" />} tone="green" />
        <KpiTile label="Items delivered" value={d.items_total} icon={<PackageCheck className="size-5" />} tone="green" />
        <KpiTile label="Missions completed" value={d.missions_completed} icon={<Truck className="size-5" />} sub={d.missions_active ? `${d.missions_active} out now` : undefined} />
        <KpiTile label="Km by volunteers" value={d.km_driven} icon={<Route className="size-5" />} />
        <KpiTile label="Critical-zone coverage" value={pct(d.critical_zone_coverage)} icon={<ShieldCheck className="size-5" />} tone="ember" sub="people in WVI ≥ 75 zones served" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card className="p-4 sm:p-6">
          <h2 className="font-display text-lg font-semibold">Items delivered by hour (IST, last 12 h)</h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer>
              <BarChart data={d.by_hour} margin={{ left: -20 }}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="hour" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: '#fff7ed' }} />
                <Bar dataKey="items" fill="#ea580c" radius={[6, 6, 0, 0]} name="Items" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {Object.keys(d.items_delivered).length > 0 && (
            <>
              <h3 className="mb-2 mt-4 text-sm font-semibold">By type</h3>
              <ItemChips items={Object.entries(d.items_delivered).map(([item, qty]) => ({ item, qty }))} />
            </>
          )}
        </Card>
        <Card className="p-4 sm:p-6">
          <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-semibold">
            <span className="relative flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-green-400 opacity-75" /><span className="relative inline-flex size-2.5 rounded-full bg-green-500" /></span>
            Live delivery feed
          </h2>
          {d.feed.length === 0 ? <EmptyState title="No deliveries yet">Deliveries appear here the moment volunteers mark them.</EmptyState> : (
            <ul className="space-y-3">
              {d.feed.map((f, i) => (
                <li key={f.t + i} className="flex gap-3">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-green-600" aria-hidden />
                  <div><p className="text-sm font-medium">{f.text}</p><p className="text-xs text-slate-500">{ago(f.t)}</p></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
