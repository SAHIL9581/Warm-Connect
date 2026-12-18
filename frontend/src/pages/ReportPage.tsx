import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertOctagon, CheckCircle2, HelpCircle, Languages, MapPin, Mic, MicOff, PhoneCall, ShieldAlert, Sparkles } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ItemQtyEditor, SourceBadge, Stepper, toItems } from '../components/domain'
import { PinPicker } from '../components/map/PinPicker'
import { Badge, Button, Card, Dialog, Field, Input, Select, Textarea, cx, useToast } from '../components/ui'
import { INDIA, useCity } from '../hooks/useCity'
import { useSpeech } from '../hooks/useSpeech'
import { useLang, useT } from '../i18n'
import { api } from '../lib/api'
import { URGENCY_COLORS, haversineKm, itemLabel } from '../lib/format'
import type { DuplicateCandidate, Need, ParseResponse, Urgency } from '../lib/types'

const EXAMPLES = [
  { label: 'Hinglish', text: 'Kashmere Gate flyover ke neeche 6 log hain, 2 bachche, kambal nahi hai' },
  { label: 'हिंदी', text: 'यमुना पुश्ता घाट के पास 10 लोग खुले में सो रहे हैं, 2 बुजुर्ग हैं, रज़ाई और खाना चाहिए' },
  { label: 'English', text: 'About 8 people near AIIMS gate 2, an old woman is shivering badly, they need blankets' },
]

interface Draft {
  people: number; children: number; elderly: number; items: Record<string, number>; urgency: Urgency
  location: string; lat: number; lon: number; contact: string
  /** false until the pin is on a real spot (AI match, city, GPS or a drag) */
  placed: boolean
}

export default function ReportPage() {
  const t = useT()
  const { lang } = useLang()
  const toast = useToast()
  const qc = useQueryClient()
  const zones = useQuery({ queryKey: ['zones'], queryFn: () => api.zones() })
  const at = useCity()
  const [text, setText] = useState('')
  const [interim, setInterim] = useState('')
  const [viaVoice, setViaVoice] = useState(false)
  const [parsed, setParsed] = useState<ParseResponse | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [center, setCenter] = useState<{ lat: number; lon: number } | undefined>()
  const [dups, setDups] = useState<DuplicateCandidate[]>([])
  const [done, setDone] = useState<Need | null>(null)

  const onSpeech = useCallback((final: string, live: string) => { setText(final); setInterim(live); setViaVoice(true) }, [])
  const speech = useSpeech(onSpeech)

  const parse = useMutation({
    mutationFn: () => api.parse(text, viaVoice ? 'voice' : 'text'),
    onSuccess: (r) => {
      setParsed(r)
      const x = r.extraction
      const known = r.suggested_lat != null && r.suggested_lon != null ? { lat: r.suggested_lat, lon: r.suggested_lon } : at.centre
      const { lat, lon } = known ?? INDIA
      setDraft({
        people: Math.max(1, x.people_count), children: x.children_count, elderly: x.elderly_count,
        items: Object.fromEntries(x.items.map((i) => [i.item, i.qty])), urgency: x.urgency,
        location: x.location_text || x.landmark_guess, lat, lon, contact: '', placed: !!known,
      })
      setCenter(known ?? undefined)
    },
    onError: (e) => toast(e.message, 'error'),
  })

  const nearestZone = useMemo(() => {
    if (!draft || !zones.data) return null
    const z = zones.data.zones.reduce((best, z) => (haversineKm(draft, z) < haversineKm(draft, best) ? z : best), zones.data.zones[0])
    return haversineKm(draft, z) <= 25 ? z : null // farther than this, the server starts a new zone
  }, [draft, zones.data])

  const body = (duplicate_of?: string) => ({
    lat: draft!.lat, lon: draft!.lon, location_text: draft!.location, people_count: draft!.people,
    children_count: draft!.children, elderly_count: draft!.elderly, items: toItems(draft!.items), urgency: draft!.urgency,
    notes: parsed?.extraction.notes_en ?? '', raw_text: text, language: parsed?.extraction.language_detected ?? 'en',
    source: (viaVoice ? 'voice' : 'text') as 'voice' | 'text', reporter_contact: draft!.contact || undefined,
    safety_flags: parsed?.extraction.safety_flags ?? [], duplicate_of,
  })

  const finish = (n: Need) => {
    setDone(n); setDups([])
    qc.invalidateQueries({ queryKey: ['needs'] }); qc.invalidateQueries({ queryKey: ['zones'] })
  }
  const create = useMutation({ mutationFn: (dup?: string) => api.createNeed(body(dup)), onSuccess: finish, onError: (e) => toast(e.message, 'error') })
  const merge = useMutation({
    mutationFn: async (target: string) => { const n = await api.createNeed(body(target)); return api.mergeNeed(n.id, target) },
    onSuccess: (n) => { toast('Added to the existing request.'); finish(n) },
    onError: (e) => toast(e.message, 'error'),
  })
  const check = useMutation({
    mutationFn: () => api.checkDuplicate({ lat: draft!.lat, lon: draft!.lon, items: toItems(draft!.items), people_count: draft!.people }),
    onSuccess: (r) => (r.candidates.length ? setDups(r.candidates) : create.mutate(undefined)),
    onError: () => create.mutate(undefined),
  })

  const reset = () => { setText(''); setParsed(null); setDraft(null); setDone(null); setViaVoice(false) }

  if (done) {
    return (
      <div className="mx-auto max-w-xl">
        <Card className="p-6 text-center sm:p-8">
          <CheckCircle2 className="mx-auto size-14 text-green-600" aria-hidden />
          <h1 className="mt-3 font-display text-3xl font-semibold" lang={lang}>{t('sent_title')}</h1>
          <p className="mt-2 text-slate-600">Request <code className="rounded bg-navy/5 px-1.5 py-0.5 font-mono text-sm">{done.id}</code> · {done.zone_name}</p>
          <div className="mt-6 text-left">
            <h2 className="mb-3 font-semibold" lang={lang}>{t('next_steps')}</h2>
            <ol className="space-y-3">
              {(['step_alloc', 'step_vol', 'step_done'] as const).map((k, i) => (
                <li key={k} className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-ember-100 text-sm font-bold text-ember-700">{i + 1}</span><span lang={lang}>{t(k)}</span></li>
              ))}
            </ol>
          </div>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button size="lg" onClick={reset}>{t('another')}</Button>
            <Link to="/" className="inline-flex min-h-13 items-center justify-center rounded-xl px-6 font-semibold ring-1 ring-navy/15 hover:bg-ember-50">See the cold map</Link>
          </div>
        </Card>
      </div>
    )
  }

  const x = parsed?.extraction
  const emergency = x?.safety_flags.includes('medical emergency')
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="font-display text-3xl font-semibold sm:text-4xl" lang={lang}>{t('report_title')}</h1>
        <p className="mt-2 text-slate-600" lang={lang}>{t('report_sub')}</p>
      </header>

      <Card className="space-y-4 p-4 sm:p-6">
        <label htmlFor="req" className="sr-only">Request text</label>
        <Textarea id="req" rows={4} maxLength={1000} value={interim ? `${text} ${interim}` : text} placeholder={t('placeholder')}
          onChange={(e) => { setText(e.target.value); setViaVoice(false) }} className="text-lg" />
        <div className="flex flex-wrap items-center gap-2">
          {speech.supported && (
            <Button type="button" variant={speech.listening ? 'danger' : 'dark'} size="lg"
              onClick={() => (speech.listening ? speech.stop() : speech.start(lang === 'hi' ? 'hi-IN' : 'en-IN'))}
              aria-pressed={speech.listening}>
              {speech.listening ? <><MicOff className="size-5" />{t('listening')}</> : <><Mic className="size-5" />{t('speak')}</>}
            </Button>
          )}
          <Button size="lg" onClick={() => parse.mutate()} loading={parse.isPending} disabled={text.trim().length < 3}>
            <Sparkles className="size-5" />{parse.isPending ? t('understanding') : t('understand')}
          </Button>
          <span className="ml-auto text-xs tabular-nums text-slate-400">{text.length}/1000</span>
        </div>
        {speech.error && <p className="text-sm text-red-700">{speech.error}</p>}
        {speech.supported && <p className="text-xs text-slate-500">Voice recognition uses {lang === 'hi' ? 'Hindi (hi-IN)' : 'Indian English (en-IN), which also catches Hinglish'} — switch EN/हिं at the top to change.</p>}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500" lang={lang}>{t('try_example')}</p>
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((ex) => (
              <button key={ex.label} onClick={() => { setText(ex.text); setViaVoice(false) }}
                className="min-h-11 max-w-full rounded-xl bg-ember-50 px-3 py-2 text-left text-sm ring-1 ring-ember-200 hover:bg-ember-100">
                <span className="font-semibold text-ember-800">{ex.label}:</span> <span className="text-slate-700">{ex.text.slice(0, 48)}…</span>
              </button>
            ))}
          </div>
        </div>
        <p className="flex items-center gap-2 text-xs text-slate-500"><ShieldAlert className="size-4 shrink-0" aria-hidden /><span lang={lang}>{t('privacy_note')}</span></p>
      </Card>

      {x && draft && !x.is_relief_request && (
        <Card className="flex gap-3 p-4 ring-amber-300"><HelpCircle className="size-6 shrink-0 text-amber-600" aria-hidden />
          <p className="text-sm">This doesn't look like a winter relief request. Add where people are, how many, and what they need — or fill in the details below.</p></Card>
      )}

      {x && draft && (
        <Card className="space-y-6 p-4 sm:p-6" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto font-display text-xl font-semibold">Check what we understood</h2>
            <SourceBadge source={parsed!.source} />
            <Badge color="#475569"><Languages className="size-3" aria-hidden />{x.language_detected}</Badge>
            <Badge color="#475569">confidence {Math.round(x.confidence * 100)}%</Badge>
          </div>

          {emergency && (
            <a href="tel:112" className="flex items-center gap-3 rounded-2xl bg-red-600 p-4 text-white shadow-lg">
              <PhoneCall className="size-7 shrink-0" aria-hidden />
              <span className="text-lg font-bold" lang={lang}>{t('call112')}</span>
            </a>
          )}
          <p className="rounded-xl bg-navy/5 p-3 text-sm"><b>Summary:</b> {x.notes_en}</p>

          <div className="grid gap-4 sm:grid-cols-3">
            {([['people', 'people', 1], ['children', 'children', 0], ['elderly', 'elderly', 0]] as const).map(([k, label, min]) => (
              <Field key={k} label={t(label)}>
                <Stepper value={draft[k]} min={min} onChange={(n) => setDraft({ ...draft, [k]: n })} label={label} />
              </Field>
            ))}
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold" lang={lang}>{t('items_needed')}</h3>
            <ItemQtyEditor value={draft.items} onChange={(items) => setDraft({ ...draft, items })} lang={lang} />
          </div>

          <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
            <Field label={t('urgency')} htmlFor="urg">
              <Select id="urg" value={draft.urgency} onChange={(e) => setDraft({ ...draft, urgency: e.target.value as Urgency })}
                style={{ color: URGENCY_COLORS[draft.urgency] }} className="font-semibold">
                {(['critical', 'high', 'medium', 'low'] as const).map((u) => <option key={u} value={u}>{u[0].toUpperCase() + u.slice(1)}</option>)}
              </Select>
            </Field>
            <div className="text-sm">
              <p className="font-semibold">Why</p>
              <p className="text-slate-600">{x.urgency_reason}</p>
              {x.safety_flags.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{x.safety_flags.map((f) => <Badge key={f} color="#dc2626"><AlertOctagon className="size-3" aria-hidden />{f}</Badge>)}</div>}
            </div>
          </div>

          {x.missing_info.length > 0 && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">Please check: {x.missing_info.join(', ')}.</p>
          )}

          <div className="space-y-2">
            <h3 className="text-sm font-semibold" lang={lang}><MapPin className="mr-1 inline size-4 text-ember-600" aria-hidden />{t('where')}</h3>
            <PinPicker lat={draft.lat} lon={draft.lon} center={center} zoom={draft.placed ? 14 : 5}
              onChange={(lat, lon) => setDraft((d) => d && { ...d, lat, lon, placed: true })} />
            <p className="text-sm text-slate-600" lang={lang}>
              {!draft.placed ? <b className="text-ember-700">Tap the map or use your location to drop the pin on the spot. </b>
                : nearestZone ? <>Zone: <b>{nearestZone.name}, {nearestZone.city}</b> · </> : <>New area — a zone will be created for it · </>}
              {t('drag_pin')}
            </p>
            <Field label={t('location_words')} htmlFor="loc">
              <Input id="loc" value={draft.location} maxLength={200} onChange={(e) => setDraft({ ...draft, location: e.target.value })} />
            </Field>
          </div>

          <Field label={t('contact')} htmlFor="contact" hint="Only coordinators see it, as 98xxxxxx21.">
            <Input id="contact" type="tel" inputMode="tel" value={draft.contact} maxLength={20} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} />
          </Field>

          <Button size="lg" className="w-full" onClick={() => check.mutate()} loading={check.isPending || create.isPending}
            disabled={toItems(draft.items).length === 0 || !draft.placed}>{t('submit')}</Button>
          {toItems(draft.items).length === 0 && <p className="text-center text-sm text-slate-500">Add at least one item.</p>}
        </Card>
      )}

      <Dialog open={dups.length > 0} onClose={() => setDups([])} title="This may already be reported">
        <p className="text-sm text-slate-600">Someone reported a similar request nearby. Adding to it avoids sending two volunteers to the same people.</p>
        <ul className="my-4 space-y-2">
          {dups.slice(0, 3).map((d) => (
            <li key={d.id} className="rounded-xl bg-ember-50 p-3 text-sm ring-1 ring-ember-200">
              <p className="font-semibold">{d.distance_m} m away · {d.hours_ago} h ago</p>
              <p className="text-slate-700">{d.people_count} people · {d.items.map((i) => `${i.qty} ${itemLabel(i.item).toLowerCase()}`).join(', ')}</p>
              {d.location_text && <p className="text-slate-500">{d.location_text}</p>}
              <Button size="sm" className="mt-2" onClick={() => merge.mutate(d.id)} loading={merge.isPending}>Add to this request</Button>
            </li>
          ))}
        </ul>
        <Button variant="secondary" className={cx('w-full')} onClick={() => create.mutate(dups[0].id)} loading={create.isPending}>
          Submit anyway (coordinator will review)
        </Button>
      </Dialog>
    </div>
  )
}
