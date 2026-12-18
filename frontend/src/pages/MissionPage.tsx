import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, CheckCircle2, Clock, Navigation, PackageCheck, Route, Sparkles, Users, Warehouse, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Marker, Polyline } from 'react-leaflet'
import { Link, useParams } from 'react-router-dom'
import { SourceBadge, StatusChip, Stepper } from '../components/domain'
import { CityMap, FitBounds, hubIcon, stopIcon } from '../components/map/CityMap'
import { Button, Card, Dialog, ErrorState, Field, Input, Skeleton, Textarea, cx, useToast } from '../components/ui'
import { useLang, useT } from '../i18n'
import { absUrl, api } from '../lib/api'
import { ITEM_LABELS, itemLabel, timeIST } from '../lib/format'
import type { Mission, Stop } from '../lib/types'

const navUrl = (lat: number, lon: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`

function DeliverDialog({ m, stop, mode, onClose }: { m: Mission; stop: Stop; mode: 'deliver' | 'skip'; onClose: () => void }) {
  const t = useT()
  const { lang } = useLang()
  const qc = useQueryClient()
  const toast = useToast()
  const [qty, setQty] = useState<Record<string, number>>(Object.fromEntries(stop.items.map((i) => [i.item, i.qty])))
  const [note, setNote] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const submit = useMutation({
    mutationFn: async () => {
      let photo_key: string | undefined
      if (file && mode === 'deliver') {
        try { photo_key = await api.uploadPhoto(file) } catch (e) { toast((e as Error).message, 'error') }
      }
      return api.deliver(m.id, stop.id, mode === 'skip'
        ? { delivered: [], note: note || 'Could not deliver', skipped: true }
        : { delivered: Object.entries(qty).filter(([, q]) => q > 0).map(([item, q]) => ({ item, qty: q })), note, photo_key })
    },
    onMutate: () => {
      // optimistic: show the stop as done right away
      qc.setQueryData<Mission>(['mission', m.id], (old) => old && {
        ...old, stops: old.stops.map((s) => s.id === stop.id ? { ...s, status: mode === 'skip' ? 'skipped' : 'delivered' } : s),
      })
      onClose()
    },
    onSuccess: (updated) => {
      qc.setQueryData(['mission', m.id], updated)
      qc.invalidateQueries({ queryKey: ['impact'] })
      toast(mode === 'skip' ? 'Stop marked as not delivered.' : 'Delivery recorded. Thank you!')
    },
    onError: (e) => { qc.invalidateQueries({ queryKey: ['mission', m.id] }); toast(e.message, 'error') },
  })
  return (
    <Dialog open onClose={onClose} title={mode === 'skip' ? t('couldnt') : `${t('confirm_delivery')} · ${stop.seq}`}>
      <form onSubmit={(e) => { e.preventDefault(); submit.mutate() }} className="space-y-4" lang={lang}>
        {mode === 'deliver' ? (
          <>
            <ul className="space-y-2">
              {stop.items.map((i) => (
                <li key={i.item} className="flex items-center justify-between gap-2 rounded-xl bg-ember-50 p-2 pl-3">
                  <span className="text-sm font-medium">{ITEM_LABELS[i.item]?.emoji} {itemLabel(i.item, lang)} <span className="text-slate-500">/ {i.qty}</span></span>
                  <Stepper value={qty[i.item]} max={i.qty} onChange={(n) => setQty({ ...qty, [i.item]: n })} label={itemLabel(i.item)} />
                </li>
              ))}
            </ul>
            <div className="rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200">
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-900"><Camera className="size-4" aria-hidden />{t('photo_warning')}</p>
              <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" aria-label="Optional photo of items"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-white file:px-3 file:font-semibold" />
            </div>
          </>
        ) : null}
        <Field label={mode === 'skip' ? t('reason') : t('note')} htmlFor="dnote">
          {mode === 'skip' ? <Textarea id="dnote" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. group had moved to a shelter" />
            : <Input id="dnote" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>{t('cancel')}</Button>
          <Button type="submit" className="flex-1" variant={mode === 'skip' ? 'dark' : 'primary'} loading={submit.isPending}>
            {mode === 'skip' ? t('couldnt') : t('confirm_delivery')}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function BriefCard({ id }: { id: string }) {
  const t = useT()
  const { lang: uiLang } = useLang()
  const [lang, setLang] = useState<'en' | 'hi'>(uiLang)
  const [asked, setAsked] = useState(false)
  const q = useQuery({ queryKey: ['brief', id, lang], queryFn: () => api.missionBrief(id, lang), enabled: asked, staleTime: Infinity })
  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto flex items-center gap-2 font-semibold"><Sparkles className="size-5 text-ember-600" aria-hidden />{t('brief')}</h2>
        <div className="flex rounded-lg bg-navy/5 p-0.5" role="group" aria-label="Brief language">
          {(['en', 'hi'] as const).map((l) => (
            <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)} className={cx('min-h-8 rounded-md px-2 text-xs font-semibold', lang === l ? 'bg-white shadow-sm' : 'text-slate-500')}>{l === 'en' ? 'English' : 'हिंदी'}</button>
          ))}
        </div>
      </div>
      {!asked ? <Button variant="secondary" onClick={() => setAsked(true)}>{t('get_brief')}</Button> :
        q.isLoading ? <Skeleton className="h-32" /> : q.isError ? <ErrorState error={q.error} retry={q.refetch} /> : q.data && (
          <div className="space-y-3 text-sm" lang={q.data.language}>
            <SourceBadge source={q.data.source} />
            <p className="text-base font-semibold">{q.data.greeting}</p>
            <p>{q.data.summary}</p>
            <ul className="list-disc space-y-0.5 pl-5">{q.data.stop_notes.map((s) => <li key={s}>{s}</li>)}</ul>
            <ul className="space-y-1">{q.data.safety.map((s) => <li key={s} className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-600" aria-hidden />{s}</li>)}</ul>
          </div>
        )}
    </Card>
  )
}

export default function MissionPage() {
  const { id = '' } = useParams()
  const t = useT()
  const { lang } = useLang()
  const qc = useQueryClient()
  const toast = useToast()
  const [dialog, setDialog] = useState<{ stop: Stop; mode: 'deliver' | 'skip' } | null>(null)
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  const q = useQuery({ queryKey: ['mission', id], queryFn: () => api.mission(id), refetchInterval: 15_000 })
  const update = (m: Mission) => { qc.setQueryData(['mission', id], m); qc.invalidateQueries({ queryKey: ['missions'] }) }
  const accept = useMutation({ mutationFn: () => api.accept(id), onSuccess: (m) => { update(m); toast('Mission accepted. Stay warm out there!') }, onError: (e) => toast(e.message, 'error') })
  const complete = useMutation({
    mutationFn: () => api.complete(id),
    onSuccess: (m) => { update(m); qc.invalidateQueries({ queryKey: ['hubs'] }); toast('Mission complete. Leftovers are back in hub stock.') },
    onError: (e) => toast(e.message, 'error'),
  })

  if (q.isLoading) return <div className="space-y-4"><Skeleton className="h-24" /><Skeleton className="h-72" /></div>
  if (q.isError) return <ErrorState error={q.error} retry={q.refetch} />
  const m = q.data!
  const live = m.status !== 'completed'
  const pending = m.stops.filter((s) => s.status === 'pending').length
  const pts: [number, number][] = [[m.hub_lat, m.hub_lon], ...m.stops.map((s) => [s.lat, s.lon] as [number, number])]

  return (
    <div className="mx-auto max-w-3xl space-y-5" lang={lang}>
      <Link to="/volunteer" className="text-sm font-semibold text-ember-700">← {t('my_missions')}</Link>
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto font-display text-2xl font-semibold">{m.volunteer_name.split(' ')[0]}'s mission</h1>
          <StatusChip status={m.status} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div className="flex items-center gap-2"><Warehouse className="size-4 text-ember-600" aria-hidden /><span><span className="block text-xs text-slate-500">{t('pick_up')}</span>{m.hub_name.split(' — ')[0]}</span></div>
          <div className="flex items-center gap-2"><Users className="size-4 text-ember-600" aria-hidden /><span><span className="block text-xs text-slate-500">{t('stops')}</span>{m.stops.length}</span></div>
          <div className="flex items-center gap-2"><Route className="size-4 text-ember-600" aria-hidden /><span><span className="block text-xs text-slate-500">km</span>{m.total_km}</span></div>
          <div className="flex items-center gap-2"><Clock className="size-4 text-ember-600" aria-hidden /><span><span className="block text-xs text-slate-500">min</span>~{m.est_minutes}</span></div>
        </div>
        {m.status === 'assigned' && <Button size="lg" className="mt-4 w-full" loading={accept.isPending} onClick={() => accept.mutate()}>{t('accept')}</Button>}
      </Card>

      <Card className="p-4">
        <h2 className="mb-2 font-semibold">{t('checklist')} · {m.hub_name}</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {m.load.map((a) => (
            <li key={a.item}>
              <label className={cx('flex min-h-12 cursor-pointer items-center gap-3 rounded-xl p-2 ring-1', checked[a.item] ? 'bg-green-50 ring-green-300' : 'ring-navy/10')}>
                <input type="checkbox" className="size-5 accent-green-600" checked={!!checked[a.item]} onChange={(e) => setChecked({ ...checked, [a.item]: e.target.checked })} />
                <span className="text-lg font-bold tabular-nums">{a.qty}</span><span>{ITEM_LABELS[a.item]?.emoji} {itemLabel(a.item, lang)}</span>
              </label>
            </li>
          ))}
        </ul>
        <a href={navUrl(m.hub_lat, m.hub_lon)} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ember-700"><Navigation className="size-4" aria-hidden />{t('navigate')} → hub</a>
      </Card>

      <CityMap className="h-72" fit={false} layers={{ zones: false, needs: false, hubs: false, routes: false }}>
        <FitBounds points={pts} />
        <Polyline positions={pts} pathOptions={{ color: '#ea580c', weight: 4 }} />
        <Marker position={[m.hub_lat, m.hub_lon]} icon={hubIcon} />
        {m.stops.map((s) => <Marker key={s.id} position={[s.lat, s.lon]} icon={stopIcon(s.seq, '#ea580c', s.status === 'delivered')} />)}
      </CityMap>

      <ol className="space-y-3">
        {m.stops.map((s) => (
          <li key={s.id}>
            <Card className={cx('p-4', s.status !== 'pending' && 'opacity-80')}>
              <div className="flex items-start gap-3">
                <span className={cx('grid size-9 shrink-0 place-items-center rounded-full font-bold text-white', s.status === 'delivered' ? 'bg-green-600' : s.status === 'skipped' ? 'bg-amber-500' : 'bg-ember-600')}>
                  {s.status === 'delivered' ? <CheckCircle2 className="size-5" /> : s.status === 'skipped' ? <XCircle className="size-5" /> : s.seq}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{s.label}</p>
                  <p className="text-sm text-slate-600">{s.people_count} people · {s.items.map((a) => `${s.status === 'delivered' ? `${a.delivered}/` : ''}${a.qty} ${itemLabel(a.item, lang)}`).join(', ')}</p>
                  {s.status !== 'pending' && <p className="mt-1 text-xs text-slate-500"><StatusChip status={s.status} /> {s.delivered_at && timeIST(s.delivered_at)} {s.note && `· ${s.note}`}</p>}
                  {s.photo_url && <a href={absUrl(s.photo_url)} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-ember-700"><Camera className="size-3" aria-hidden />Item photo</a>}
                </div>
              </div>
              {s.status === 'pending' && live && (
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <a href={navUrl(s.lat, s.lon)} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold ring-1 ring-navy/15 hover:bg-ember-50">
                    <Navigation className="size-4" aria-hidden />{t('navigate')}</a>
                  <Button size="lg" className="text-sm" onClick={() => setDialog({ stop: s, mode: 'deliver' })}><PackageCheck className="size-4" />{t('delivered')}</Button>
                  <Button size="lg" variant="secondary" className="text-sm" onClick={() => setDialog({ stop: s, mode: 'skip' })}>{t('couldnt')}</Button>
                </div>
              )}
            </Card>
          </li>
        ))}
      </ol>

      <BriefCard id={m.id} />

      {live && (
        <Button size="lg" variant={pending ? 'secondary' : 'primary'} className="w-full" loading={complete.isPending}
          onClick={() => (!pending || confirm(`${pending} stop(s) not visited. Their items go back to the hub. Complete anyway?`)) && complete.mutate()}>
          <CheckCircle2 className="size-5" />{t('complete')}
        </Button>
      )}
      {dialog && <DeliverDialog m={m} stop={dialog.stop} mode={dialog.mode} onClose={() => setDialog(null)} />}
    </div>
  )
}
