import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, CloudMoon, GitMerge, Layers as LayersIcon, Mail, MoonStar, RefreshCw, Send, Sparkles, Truck, Undo2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AllocationPreview, MissionCard, NeedCard, NightBriefCard, StatusChip, UrgencyBadge, WviBadge } from '../components/domain'
import { onKeyError, useCoordinatorKeyPrompt } from '../components/layout/AppShell'
import { CityMap, WviLegend, type Layers } from '../components/map/CityMap'
import { Badge, Button, Card, EmptyState, ErrorState, Select, Skeleton, cx, useToast } from '../components/ui'
import { useCity } from '../hooks/useCity'
import { api } from '../lib/api'
import { ITEM_IDS, ITEM_LABELS, WVI_COLORS, dateTimeIST, itemLabel, timeIST } from '../lib/format'
import type { AllocationResult, Urgency } from '../lib/types'

type Tab = 'tonight' | 'needs' | 'allocate' | 'hubs' | 'zones' | 'alerts'
const TABS: [Tab, string][] = [['tonight', 'Tonight'], ['needs', 'Needs'], ['allocate', 'Allocate'], ['hubs', 'Hubs & pledges'], ['zones', 'Zones'], ['alerts', 'Alerts']]
const LIVE = 15_000

export default function CoordinatorPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const { ensure, dialog } = useCoordinatorKeyPrompt()
  const [tab, setTab] = useState<Tab>('tonight')
  const [layers, setLayers] = useState<Layers>({ zones: true, needs: true, hubs: true, routes: true })
  const [preview, setPreview] = useState<AllocationResult | null>(null)
  const [briefLang, setBriefLang] = useState<'en' | 'hi'>('en')
  const [needFilter, setNeedFilter] = useState<'active' | 'duplicates' | 'all'>('active')

  const zones = useQuery({ queryKey: ['zones'], queryFn: () => api.zones(), refetchInterval: LIVE })
  const needs = useQuery({ queryKey: ['needs', 'all'], queryFn: () => api.needs(), refetchInterval: LIVE })
  const hubs = useQuery({ queryKey: ['hubs'], queryFn: api.hubs, refetchInterval: LIVE })
  const missions = useQuery({ queryKey: ['missions'], queryFn: () => api.missions(), refetchInterval: LIVE })
  const pledges = useQuery({ queryKey: ['pledges'], queryFn: api.pledges, refetchInterval: LIVE })
  const nw = useQuery({ queryKey: ['nightwatch'], queryFn: api.nightwatch })
  const health = useQuery({ queryKey: ['health'], queryFn: api.health })
  const outbox = useQuery({ queryKey: ['outbox'], queryFn: api.outbox, enabled: tab === 'alerts' && health.data?.notifier === 'outbox', refetchInterval: LIVE })

  const refreshAll = () => ['zones', 'needs', 'hubs', 'missions', 'pledges', 'impact', 'outbox'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
  const fail = (e: Error) => { onKeyError(e); toast(e.message, 'error') }

  const runNw = useMutation({
    mutationFn: () => api.runNightwatch(briefLang),
    onSuccess: (r) => { qc.setQueryData(['nightwatch'], { snapshot: null, brief: r.brief }); refreshAll(); toast(`Night Watch done · ${(r.summary.surge_zones as string[]).length} surge zones · alerts sent`) },
    onError: fail,
  })
  const dry = useMutation({ mutationFn: () => api.allocate(true), onSuccess: setPreview, onError: fail })
  const commit = useMutation({
    mutationFn: () => api.allocate(false),
    onSuccess: (r) => { setPreview(null); refreshAll(); toast(`${r.missions.length} missions dispatched — volunteers notified.`) },
    onError: fail,
  })
  const receive = useMutation({ mutationFn: api.receivePledge, onSuccess: () => { refreshAll(); toast('Pledge received into hub stock.') }, onError: fail })
  const patch = useMutation({
    mutationFn: (a: { id: string; body: Parameters<typeof api.patchNeed>[1]; clear?: boolean }) => api.patchNeed(a.id, a.body, a.clear),
    onSuccess: () => { refreshAll(); toast('Request updated.') }, onError: fail,
  })
  const merge = useMutation({ mutationFn: (a: { id: string; target: string }) => api.mergeNeed(a.id, a.target), onSuccess: () => { refreshAll(); toast('Merged into the original request.') }, onError: fail })

  const at = useCity()
  const allNeeds = (needs.data ?? []).filter(at.need)
  const activeNeeds = allNeeds.filter((n) => ['open', 'assigned', 'partially_fulfilled'].includes(n.status))
  const shownNeeds = needFilter === 'all' ? allNeeds : needFilter === 'duplicates' ? activeNeeds.filter((n) => n.duplicate_of) : activeNeeds
  const activeMissions = (missions.data ?? []).filter((m) => m.status !== 'completed' && at.byHub(m))
  const mapMissions = (preview?.missions ?? activeMissions).filter(at.byHub)
  const z = useMemo(() => (zones.data?.zones ?? []).filter(at.zone), [zones.data, at])
  const hubsIn = (hubs.data ?? []).filter(at.hub)
  const sortedZones = useMemo(() => [...z].sort((a, b) => b.wvi - a.wvi), [z])
  const dupCount = activeNeeds.filter((n) => n.duplicate_of).length

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-3 rounded-2xl bg-navy px-5 py-4 text-white">
        <MoonStar className="size-7 text-ember-200" aria-hidden />
        <div className="mr-auto">
          <h1 className="font-display text-2xl font-semibold">Night operations centre <span className="text-ember-200">· {at.label}</span></h1>
          <p className="text-sm text-slate-300">Live every 15 s · {zones.data ? `forecast ${zones.data.weather_source} · updated ${timeIST(zones.data.generated_at)} IST` : 'loading…'}</p>
        </div>
        <div className="flex gap-4 text-center text-sm">
          <div><div className="text-2xl font-bold tabular-nums">{activeNeeds.filter((n) => !n.duplicate_of && n.status !== 'assigned').length}</div><div className="text-slate-300">unassigned</div></div>
          <div><div className="text-2xl font-bold tabular-nums">{activeMissions.length}</div><div className="text-slate-300">missions out</div></div>
          <div><div className="text-2xl font-bold tabular-nums">{z.filter((x) => x.surge).length}</div><div className="text-slate-300">surge zones</div></div>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="space-y-2 lg:sticky lg:top-24 lg:self-start">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Map layers">
            <LayersIcon className="size-4 text-slate-500" aria-hidden />
            {(Object.keys(layers) as (keyof Layers)[]).map((k) => (
              <button key={k} aria-pressed={layers[k]} onClick={() => setLayers({ ...layers, [k]: !layers[k] })}
                className={cx('min-h-9 rounded-lg px-3 text-xs font-semibold ring-1', layers[k] ? 'bg-navy text-white ring-navy' : 'bg-white text-slate-600 ring-navy/15')}>
                {k === 'routes' ? (preview ? 'proposed routes' : 'mission routes') : k}
              </button>
            ))}
          </div>
          <CityMap zones={z} needs={activeNeeds.filter((n) => !n.duplicate_of)} hubs={hubsIn} missions={mapMissions} layers={layers} className="h-[60vh] min-h-[420px]" />
          <WviLegend />
        </div>

        <div className="min-w-0">
          <div className="mb-3 flex gap-1 overflow-x-auto rounded-xl bg-navy/5 p-1" role="tablist">
            {TABS.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={cx('min-h-10 shrink-0 rounded-lg px-3 text-sm font-semibold', tab === k ? 'bg-white shadow-sm' : 'text-slate-600')}>
                {label}{k === 'needs' && dupCount > 0 && <span className="ml-1 rounded-full bg-violet-600 px-1.5 text-[10px] text-white">{dupCount}</span>}
              </button>
            ))}
          </div>

          {tab === 'tonight' && (
            <Card className="p-4 sm:p-5">
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <h2 className="mr-auto flex items-center gap-2 font-semibold"><CloudMoon className="size-5 text-ember-600" aria-hidden />Night brief</h2>
                <Select aria-label="Brief language" value={briefLang} onChange={(e) => setBriefLang(e.target.value as 'en' | 'hi')} className="!min-h-9 w-28 text-sm">
                  <option value="en">English</option><option value="hi">हिंदी</option>
                </Select>
                <Button size="sm" loading={runNw.isPending} onClick={() => ensure(() => runNw.mutate())}><Sparkles className="size-4" />Run Night Watch now</Button>
              </div>
              <p className="mb-4 text-xs text-slate-500">Runs automatically at 18:00 IST via Amazon EventBridge Scheduler: refreshes tonight's forecast and WVI, re-prioritises requests, writes this brief and emails coordinators and volunteers via SNS.</p>
              {nw.isLoading ? <Skeleton className="h-60" /> : nw.data?.brief ? <NightBriefCard brief={nw.data.brief} /> :
                <EmptyState title="No brief yet tonight">Press <b>Run Night Watch now</b> to generate it.</EmptyState>}
            </Card>
          )}

          {tab === 'needs' && (
            <div className="space-y-3">
              <div className="flex gap-1" role="group" aria-label="Filter requests">
                {(['active', 'duplicates', 'all'] as const).map((f) => (
                  <button key={f} aria-pressed={needFilter === f} onClick={() => setNeedFilter(f)}
                    className={cx('min-h-9 rounded-lg px-3 text-sm font-semibold ring-1', needFilter === f ? 'bg-navy text-white ring-navy' : 'bg-white ring-navy/15')}>{f}</button>
                ))}
              </div>
              {needs.isLoading ? <Skeleton className="h-40" /> : needs.isError ? <ErrorState error={needs.error} retry={needs.refetch} /> :
                shownNeeds.length === 0 ? <EmptyState title="Nothing here" /> : shownNeeds.map((n) => (
                  <NeedCard key={n.id} need={n} actions={n.status === 'cancelled' || n.status === 'fulfilled' ? undefined : (
                    <>
                      <Select aria-label="Change urgency" value={n.urgency} className="!min-h-9 w-32 text-sm"
                        onChange={(e) => ensure(() => patch.mutate({ id: n.id, body: { urgency: e.target.value as Urgency } }))}>
                        {(['critical', 'high', 'medium', 'low'] as const).map((u) => <option key={u} value={u}>{u}</option>)}
                      </Select>
                      {n.duplicate_of && <>
                        <Button size="sm" variant="dark" onClick={() => merge.mutate({ id: n.id, target: n.duplicate_of! })}><GitMerge className="size-4" />Merge into {n.duplicate_of}</Button>
                        <Button size="sm" variant="secondary" onClick={() => ensure(() => patch.mutate({ id: n.id, body: {}, clear: true }))}>Not a duplicate</Button>
                      </>}
                      <Button size="sm" variant="ghost" onClick={() => ensure(() => patch.mutate({ id: n.id, body: { status: 'cancelled' } }))}><Ban className="size-4" />Cancel</Button>
                    </>
                  )} />
                ))}
            </div>
          )}

          {tab === 'allocate' && (
            <div className="space-y-3">
              <Card className="p-4 sm:p-5">
                <h2 className="font-semibold">Allocate tonight's stock</h2>
                <p className="mt-1 text-sm text-slate-600">Orders requests by priority, takes stock from the nearest hub (donor lots first, oldest first), packs it into volunteer vehicles by capacity and plans each route (nearest-neighbour + 2-opt).</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button variant={preview ? 'secondary' : 'primary'} loading={dry.isPending} onClick={() => dry.mutate()}><RefreshCw className="size-4" />Preview allocation</Button>
                  {preview && preview.missions.length > 0 && (
                    <Button loading={commit.isPending} onClick={() => ensure(() => commit.mutate())}><Send className="size-4" />Dispatch {preview.missions.length} missions</Button>
                  )}
                  {preview && <Button variant="ghost" onClick={() => setPreview(null)}><Undo2 className="size-4" />Discard</Button>}
                </div>
              </Card>
              {preview && (preview.missions.length === 0
                ? <EmptyState title="Nothing to dispatch">{preview.unmet.length ? 'Stock or volunteers are short — see unmet below.' : 'All requests are covered or in transit.'}</EmptyState>
                : <Card className="p-4 sm:p-5"><h3 className="mb-3 font-semibold">Proposal (not yet sent){at.city && <span className="font-normal text-slate-500"> · covers all cities; map shows {at.city}</span>}</h3><AllocationPreview result={preview} /></Card>)}
              <h3 className="pt-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Missions out tonight</h3>
              {activeMissions.length === 0 ? <EmptyState title="No missions out" icon={<Truck className="size-7 text-slate-400" />} /> :
                activeMissions.map((m) => <MissionCard key={m.id} m={m} to={`/mission/${m.id}`} />)}
            </div>
          )}

          {tab === 'hubs' && (
            <div className="space-y-3">
              {hubsIn.map((h) => (
                <Card key={h.id} className="p-4">
                  <p className="font-semibold">{h.name}</p>
                  <p className="text-xs text-slate-500">{h.address} · {h.open_hours}</p>
                  <div className="mt-3 grid grid-cols-4 gap-2 text-center sm:grid-cols-8">
                    {ITEM_IDS.map((id) => (
                      <div key={id} className={cx('rounded-lg p-1.5', (h.stock[id] ?? 0) < 15 ? 'bg-red-50 text-red-800' : 'bg-navy/5')} title={itemLabel(id)}>
                        <div aria-hidden>{ITEM_LABELS[id].emoji}</div>
                        <div className="text-sm font-bold tabular-nums">{h.stock[id] ?? 0}</div>
                        <div className="truncate text-[10px] text-slate-500">{itemLabel(id).split(' ')[0]}</div>
                      </div>
                    ))}
                  </div>
                </Card>
              ))}
              <h3 className="pt-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Pledges</h3>
              {(pledges.data ?? []).filter(at.byHub).map((p) => (
                <Card key={p.id} className="flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <Link to={`/pledge/${p.id}`} className="font-semibold hover:underline">{p.donor_display_name}</Link>
                    <p className="text-xs text-slate-500">{p.items.map((i) => `${i.qty} ${itemLabel(i.item).toLowerCase()}`).join(', ')} · {p.hub_name} · {dateTimeIST(p.created_at)}</p>
                  </div>
                  <StatusChip status={p.status} />
                  {p.status === 'pledged' && <Button size="sm" variant="dark" loading={receive.isPending && receive.variables === p.id} onClick={() => ensure(() => receive.mutate(p.id))}>Mark received</Button>}
                </Card>
              ))}
            </div>
          )}

          {tab === 'zones' && (
            <Card className="divide-y divide-navy/5">
              {sortedZones.map((zone) => (
                <div key={zone.id} className="p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-auto font-semibold">{zone.name}</span>
                    <WviBadge wvi={zone.wvi} level={zone.level} surge={zone.surge} />
                    <span className="text-xs tabular-nums text-slate-500">{zone.tonight_min_feels_c.toFixed(0)} °C</span>
                  </div>
                  <div className="mt-2 grid grid-cols-5 gap-1.5">
                    {Object.entries(zone.components).map(([k, v]) => (
                      <div key={k} title={`${k}: ${v}/100`}>
                        <div className="h-1.5 overflow-hidden rounded-full bg-navy/5"><div className="h-full" style={{ width: `${v}%`, background: WVI_COLORS[zone.level] }} /></div>
                        <div className="mt-0.5 text-[10px] text-slate-500">{k} {v}</div>
                      </div>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{zone.drivers.join(' · ')}</p>
                </div>
              ))}
            </Card>
          )}

          {tab === 'alerts' && (
            <div className="space-y-3">
              {health.data?.notifier === 'sns' ? (
                <EmptyState title="Alerts go out through Amazon SNS" icon={<Mail className="size-7 text-slate-400" />}>Subscribed volunteers and coordinators receive them by email (after confirming the AWS subscription).</EmptyState>
              ) : (outbox.data ?? []).length === 0 ? <EmptyState title="Outbox is empty" icon={<Mail className="size-7 text-slate-400" />}>Dispatch missions or run Night Watch to see alerts here.</EmptyState> :
                outbox.data!.map((o) => (
                  <Card key={o.t + o.subject} className="p-4">
                    <div className="flex flex-wrap items-center gap-2"><Badge color="#2563eb">to: {o.audience}</Badge><span className="text-xs text-slate-500">{timeIST(o.t)} IST</span></div>
                    <p className="mt-1 font-semibold">{o.subject}</p>
                    <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-slate-600">{o.message}</pre>
                  </Card>
                ))}
              <p className="text-xs text-slate-500">Locally, alerts are kept in this outbox. On AWS they are published to an SNS topic with an <code>audience</code> attribute (coordinator · volunteer · volunteer:&lt;id&gt; · donor:&lt;pledge&gt;).</p>
            </div>
          )}
        </div>
      </div>
      <p className="text-xs text-slate-500">Urgency colours: <UrgencyBadge urgency="critical" /> <UrgencyBadge urgency="high" /> <UrgencyBadge urgency="medium" /> <UrgencyBadge urgency="low" /></p>
      {dialog}
    </div>
  )
}
