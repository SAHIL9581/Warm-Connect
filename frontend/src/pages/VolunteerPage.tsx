import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MailCheck, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import { MissionCard } from '../components/domain'
import { PinPicker } from '../components/map/PinPicker'
import { Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton, cx, useToast } from '../components/ui'
import { useIdentity } from '../hooks/useIdentity'
import { useLang, useT } from '../i18n'
import { api } from '../lib/api'
import { INDIA, useCity } from '../hooks/useCity'
import { VEHICLE_EMOJI } from '../lib/format'

function SignUp({ onDone }: { onDone: (v: { id: string; name: string; vehicle: string }) => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const { centre } = useCity()
  const start = centre ?? INDIA
  const [f, setF] = useState({ name: '', email: '', vehicle: 'bike', from: '19:00', to: '23:30', hi: true, en: true, lat: start.lat, lon: start.lon })
  const m = useMutation({
    mutationFn: () => api.signUp({
      name: f.name.trim(), email: f.email.trim() || undefined, lat: f.lat, lon: f.lon, vehicle: f.vehicle,
      available_from: f.from, available_to: f.to, languages: [f.hi && 'hi', f.en && 'en'].filter(Boolean) as string[],
    }),
    onSuccess: (v) => {
      qc.invalidateQueries({ queryKey: ['volunteers'] })
      toast(v.email_subscription_pending ? 'Welcome! Confirm the AWS email we just sent to get mission alerts.' : 'Welcome aboard!')
      onDone(v)
    },
    onError: (e) => toast(e.message, 'error'),
  })
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate() }} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" htmlFor="vn"><Input id="vn" required maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email (optional)" htmlFor="ve" hint="Mission alerts via Amazon SNS. Never shown to others.">
          <Input id="ve" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Field>
        <Field label="Vehicle" htmlFor="vv">
          <Select id="vv" value={f.vehicle} onChange={(e) => setF({ ...f, vehicle: e.target.value })}>
            <option value="bike">🏍️ Bike (10 units)</option><option value="auto">🛺 Auto (30)</option>
            <option value="car">🚗 Car (40)</option><option value="van">🚐 Van (120)</option>
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Free from" htmlFor="vf"><Input id="vf" type="time" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
          <Field label="Until" htmlFor="vt"><Input id="vt" type="time" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
        </div>
      </div>
      <fieldset className="flex gap-4 text-sm"><legend className="mb-1 font-semibold">Languages</legend>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-ember-600" checked={f.hi} onChange={(e) => setF({ ...f, hi: e.target.checked })} />हिंदी</label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-ember-600" checked={f.en} onChange={(e) => setF({ ...f, en: e.target.checked })} />English</label>
      </fieldset>
      <div>
        <p className="mb-2 text-sm font-semibold">Home area (approximate is fine)</p>
        <PinPicker lat={f.lat} lon={f.lon} zoom={centre ? 12 : 5} onChange={(lat, lon) => setF((x) => ({ ...x, lat, lon }))} className="h-56" />
      </div>
      <Button type="submit" size="lg" className="w-full" loading={m.isPending}><UserPlus className="size-5" />Sign up</Button>
    </form>
  )
}

export default function VolunteerPage() {
  const t = useT()
  const { lang } = useLang()
  const [identity, setIdentity] = useIdentity()
  const [tab, setTab] = useState<'pick' | 'new'>('pick')
  const vols = useQuery({ queryKey: ['volunteers'], queryFn: api.volunteers })
  const at = useCity()
  const missions = useQuery({
    queryKey: ['missions', identity?.id], queryFn: () => api.missions({ volunteer_id: identity!.id }),
    enabled: !!identity, refetchInterval: 15_000,
  })

  if (!identity) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <header>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl" lang={lang}>{t('vol_title')}</h1>
          <p className="mt-2 text-slate-600">Tell us who you are to see tonight's mission.</p>
        </header>
        <Card className="p-4 sm:p-6">
          <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-navy/5 p-1" role="tablist">
            {([['pick', "I'm registered", Users], ['new', 'Sign up', UserPlus]] as const).map(([k, label, Icon]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={cx('flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold', tab === k ? 'bg-white shadow-sm' : 'text-slate-500')}>
                <Icon className="size-4" aria-hidden />{label}
              </button>
            ))}
          </div>
          {tab === 'new' ? <SignUp onDone={(v) => setIdentity({ id: v.id, name: v.name, vehicle: v.vehicle })} /> : vols.isLoading ? <Skeleton className="h-60" /> :
            vols.isError ? <ErrorState error={vols.error} retry={vols.refetch} /> : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {vols.data!.filter(at.volunteer).map((v) => (
                  <li key={v.id}>
                    <button onClick={() => setIdentity({ id: v.id, name: v.name, vehicle: v.vehicle })}
                      className="flex min-h-14 w-full items-center gap-3 rounded-xl bg-white p-3 text-left ring-1 ring-navy/10 hover:bg-ember-50 hover:ring-ember-300">
                      <span className="text-2xl" aria-hidden>{VEHICLE_EMOJI[v.vehicle]}</span>
                      <span><span className="block font-semibold">{v.name}</span><span className="text-xs text-slate-500">{v.vehicle} · {v.available_from}–{v.available_to}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </Card>
      </div>
    )
  }

  const list = missions.data ?? []
  const active = list.filter((m) => m.status !== 'completed')
  const done = list.filter((m) => m.status === 'completed')
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card className="flex items-center gap-3 p-4">
        <span className="text-3xl" aria-hidden>{VEHICLE_EMOJI[identity.vehicle]}</span>
        <div className="flex-1"><p className="text-xs text-slate-500" lang={lang}>{t('you_are')}</p><p className="font-semibold">{identity.name} ({identity.vehicle})</p></div>
        <Button variant="secondary" size="sm" onClick={() => setIdentity(null)}>{t('switch')}</Button>
      </Card>
      <section>
        <h1 className="mb-3 font-display text-2xl font-semibold" lang={lang}>{t('my_missions')}</h1>
        {missions.isLoading ? <Skeleton className="h-28" /> : missions.isError ? <ErrorState error={missions.error} retry={missions.refetch} /> :
          active.length === 0 ? <EmptyState title="Nothing assigned yet" icon={<MailCheck className="size-7 text-slate-400" />}><span lang={lang}>{t('no_missions')}</span></EmptyState> : (
            <div className="space-y-3">{active.map((m) => <MissionCard key={m.id} m={m} to={`/mission/${m.id}`} />)}</div>
          )}
      </section>
      {done.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Completed</h2>
          <div className="space-y-3">{done.map((m) => <MissionCard key={m.id} m={m} to={`/mission/${m.id}`} />)}</div>
        </section>
      )}
    </div>
  )
}
