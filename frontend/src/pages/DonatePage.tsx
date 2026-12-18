import { useMutation, useQuery } from '@tanstack/react-query'
import { Clock, HandHeart, LocateFixed, MapPin, TrendingDown } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ItemQtyEditor, toItems } from '../components/domain'
import { CityMap } from '../components/map/CityMap'
import { Button, Card, ErrorState, Field, Input, Skeleton, cx, useToast } from '../components/ui'
import { useCity } from '../hooks/useCity'
import { api } from '../lib/api'
import { ITEM_IDS, ITEM_LABELS, haversineKm, itemLabel } from '../lib/format'

export default function DonatePage() {
  const nav = useNavigate()
  const toast = useToast()
  const hubs = useQuery({ queryKey: ['hubs'], queryFn: api.hubs })
  const needs = useQuery({ queryKey: ['needs', 'active'], queryFn: () => api.needs('open,assigned,partially_fulfilled') })
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [items, setItems] = useState<Record<string, number>>({ blanket: 10 })
  const [hubId, setHubId] = useState<string | null>(null)
  const [me, setMe] = useState<{ lat: number; lon: number } | null>(null)
  const at = useCity()
  const hubsIn = useMemo(() => (hubs.data ?? []).filter(at.hub), [hubs.data, at])

  // what's short tonight: open demand minus stock across all hubs
  const gaps = useMemo(() => {
    const demand: Record<string, number> = {}
    for (const n of needs.data ?? []) {
      if (n.duplicate_of || !at.need(n)) continue
      for (const i of n.items) demand[i.item] = (demand[i.item] ?? 0) + i.qty - i.qty_fulfilled
    }
    const stock: Record<string, number> = {}
    for (const h of hubsIn) for (const [k, v] of Object.entries(h.stock)) stock[k] = (stock[k] ?? 0) + v
    return ITEM_IDS.map((id) => ({ id, demand: demand[id] ?? 0, stock: stock[id] ?? 0, gap: (demand[id] ?? 0) - (stock[id] ?? 0) }))
      .filter((g) => g.demand > 0).sort((a, b) => b.gap - a.gap || b.demand - a.demand)
  }, [needs.data, hubsIn, at])

  const sortedHubs = useMemo(() => {
    const list = hubsIn
    return me ? [...list].sort((a, b) => haversineKm(me, a) - haversineKm(me, b)) : list
  }, [hubsIn, me])
  const selected = hubId ?? sortedHubs[0]?.id

  const locate = () => navigator.geolocation?.getCurrentPosition(
    (p) => setMe({ lat: p.coords.latitude, lon: p.coords.longitude }),
    () => toast('Location not available — pick a hub from the list.', 'error'),
  )

  const pledge = useMutation({
    mutationFn: () => api.createPledge({ donor_display_name: name.trim() || 'Anonymous', donor_email: email.trim() || undefined, hub_id: selected!, items: toItems(items) }),
    onSuccess: (p) => nav(`/pledge/${p.pledge.id}`),
    onError: (e) => toast(e.message, 'error'),
  })

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <header>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">Give warmth, see where it goes</h1>
          <p className="mt-2 text-slate-600">Items only — no money. Drop them at a hub; every blanket is traced to the spot it reaches.</p>
        </header>
        <Card className="space-y-6 p-4 sm:p-6">
          <form onSubmit={(e) => { e.preventDefault(); pledge.mutate() }} className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Display name (public)" htmlFor="dn" hint='Shown on the public ledger. Leave blank for "Anonymous".'>
                <Input id="dn" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Anonymous" />
              </Field>
              <Field label="Email (optional, private)" htmlFor="em" hint="For delivery updates by email. Never shown publicly.">
                <Input id="em" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
            </div>
            <div>
              <h2 className="mb-2 text-sm font-semibold">What will you give?</h2>
              <ItemQtyEditor value={items} onChange={setItems} />
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Drop-off hub</h2>
                <Button type="button" variant="ghost" size="sm" onClick={locate}><LocateFixed className="size-4" />Nearest to me</Button>
              </div>
              {hubs.isLoading ? <Skeleton className="h-40" /> : hubs.isError ? <ErrorState error={hubs.error} retry={hubs.refetch} /> : (
                <div role="radiogroup" aria-label="Drop-off hub" className="grid gap-2">
                  {sortedHubs.map((h) => (
                    <button type="button" role="radio" aria-checked={selected === h.id} key={h.id} onClick={() => setHubId(h.id)}
                      className={cx('flex items-start gap-3 rounded-xl p-3 text-left ring-1 transition-colors',
                        selected === h.id ? 'bg-ember-50 ring-2 ring-ember-500' : 'bg-white ring-navy/10 hover:bg-ember-50/50')}>
                      <MapPin className="mt-0.5 size-5 shrink-0 text-ember-600" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{h.name}</span>
                        <span className="block text-sm text-slate-500">{h.address}</span>
                        <span className="mt-1 flex items-center gap-1 text-xs text-slate-500"><Clock className="size-3" aria-hidden />{h.open_hours}</span>
                      </span>
                      {me && <span className="text-sm font-semibold tabular-nums text-slate-600">{haversineKm(me, h).toFixed(1)} km</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Button type="submit" size="lg" className="w-full" loading={pledge.isPending} disabled={!selected || toItems(items).length === 0}>
              <HandHeart className="size-5" />Pledge {toItems(items).reduce((s, i) => s + i.qty, 0)} items
            </Button>
          </form>
        </Card>
      </div>

      <aside className="space-y-4">
        <Card className="p-4">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><TrendingDown className="size-5 text-red-600" aria-hidden />What's needed most tonight</h2>
          <p className="mb-3 text-xs text-slate-500">Open requests minus stock at hubs in {at.label}</p>
          {needs.isLoading ? <Skeleton className="h-40" /> : (
            <ul className="space-y-2">
              {gaps.slice(0, 6).map((g) => (
                <li key={g.id}>
                  <button type="button" onClick={() => setItems((v) => ({ ...v, [g.id]: Math.max(v[g.id] ?? 0, Math.max(g.gap, 5)) }))}
                    className="w-full rounded-xl p-2 text-left hover:bg-ember-50" aria-label={`Add ${itemLabel(g.id)} to pledge`}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium"><span aria-hidden className="mr-1">{ITEM_LABELS[g.id].emoji}</span>{itemLabel(g.id)}</span>
                      <span className={cx('font-bold tabular-nums', g.gap > 0 ? 'text-red-700' : 'text-green-700')}>{g.gap > 0 ? `${g.gap} short` : 'covered'}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-navy/5">
                      <div className={cx('h-full', g.gap > 0 ? 'bg-red-500' : 'bg-green-500')} style={{ width: `${Math.min(100, (g.stock / g.demand) * 100)}%` }} />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">{g.stock} in stock · {g.demand} requested</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-slate-500">Tap an item to add it to your pledge.</p>
        </Card>
        <CityMap hubs={hubsIn} className="h-64" layers={{ zones: false, needs: false, hubs: true, routes: false }} />
      </aside>
    </div>
  )
}
