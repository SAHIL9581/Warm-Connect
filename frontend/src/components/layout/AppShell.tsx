import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Cloud, Database, Download, HandHeart, Info, MapPin, Megaphone, RotateCcw, Sparkles, Truck, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useCity } from '../../hooks/useCity'
import { useInstallPrompt } from '../../hooks/useInstallPrompt'
import { useLang } from '../../i18n'
import { api, coordinatorKey } from '../../lib/api'
import { Logo } from '../domain'
import { Button, Dialog, Field, Input, cx, useToast } from '../ui'

const ROLES = [
  { to: '/report', label: 'Reporter', hi: 'रिपोर्टर', icon: Megaphone },
  { to: '/donate', label: 'Donor', hi: 'दानदाता', icon: HandHeart },
  { to: '/volunteer', label: 'Volunteer', hi: 'स्वयंसेवक', icon: Truck },
  { to: '/coordinate', label: 'Coordinator', hi: 'समन्वयक', icon: Users },
]

function RoleSwitcher() {
  const { lang } = useLang()
  const loc = useLocation()
  const activeFor = (to: string) => loc.pathname.startsWith(to) ||
    (to === '/donate' && loc.pathname.startsWith('/pledge')) || (to === '/volunteer' && loc.pathname.startsWith('/mission'))
  return (
    <nav aria-label="Choose your role" className="flex gap-1 overflow-x-auto rounded-2xl bg-navy/5 p-1">
      {ROLES.map(({ to, label, hi, icon: Icon }) => (
        <NavLink key={to} to={to} className={cx('flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition-colors',
          activeFor(to) ? 'bg-white text-ember-700 shadow-sm' : 'text-slate-600 hover:text-navy')}
          aria-current={activeFor(to) ? 'page' : undefined}>
          <Icon className="size-4" aria-hidden /><span lang={lang}>{lang === 'hi' ? hi : label}</span>
        </NavLink>
      ))}
    </nav>
  )
}

function CityPicker() {
  const { city, setCity, cities } = useCity()
  return (
    <label className="relative flex items-center">
      <span className="sr-only">City</span>
      <MapPin className="pointer-events-none absolute left-2.5 size-4 text-ember-700" aria-hidden />
      <select value={city} onChange={(e) => setCity(e.target.value)}
        className="min-h-10 max-w-40 appearance-none rounded-xl bg-navy/5 py-1 pl-8 pr-3 text-sm font-semibold text-navy focus:outline-none focus-visible:ring-2 focus-visible:ring-ember-500">
        <option value="">All India</option>
        {cities.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    </label>
  )
}

function InstallButton() {
  const { lang } = useLang()
  const install = useInstallPrompt()
  if (!install) return null
  const label = lang === 'hi' ? 'ऐप इंस्टॉल करें' : 'Install app'
  return (
    <button onClick={install} aria-label={label} title={label}
      className="flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-xl bg-ember-600 px-2.5 text-sm font-semibold text-white hover:bg-ember-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-500 focus-visible:ring-offset-2">
      <Download className="size-4" aria-hidden />
      <span className="hidden sm:inline" lang={lang}>{label}</span>
    </button>
  )
}

function NavBar() {
  const { lang, setLang } = useLang()
  const link = ({ isActive }: { isActive: boolean }) =>
    cx('hidden rounded-lg px-3 py-2 text-sm font-semibold lg:block', isActive ? 'text-ember-700' : 'text-slate-600 hover:text-navy')
  return (
    <header className="sticky top-0 z-[1100] border-b border-navy/5 bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-2.5">
        <Link to="/" className="flex items-center gap-2" aria-label="WarmConnect home">
          <Logo className="size-8" />
          <span className="font-display text-xl font-bold tracking-tight">WarmConnect</span>
        </Link>
        <div className="order-3 w-full md:order-none md:ml-4 md:w-auto"><RoleSwitcher /></div>
        <div className="ml-auto flex items-center gap-1">
          <NavLink to="/impact" className={link}>Impact</NavLink>
          <NavLink to="/how-it-works" className={link}>How it works</NavLink>
          <InstallButton />
          <CityPicker />
          <div className="flex rounded-xl bg-navy/5 p-1" role="group" aria-label="Language">
            {(['en', 'hi'] as const).map((l) => (
              <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l}
                className={cx('min-h-8 rounded-lg px-2.5 text-sm font-semibold', lang === l ? 'bg-white shadow-sm' : 'text-slate-500')}>
                {l === 'en' ? 'EN' : 'हिं'}
              </button>
            ))}
          </div>
        </div>
      </div>
    </header>
  )
}

/** Wrap a privileged action: asks for the coordinator key once per browser session. */
export function useCoordinatorKeyPrompt() {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState<(() => void) | null>(null)
  const ensure = (fn: () => void) => {
    if (coordinatorKey.get()) fn()
    else { setPending(() => fn); setOpen(true) }
  }
  const dialog = <KeyDialog open={open} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); pending?.() }} />
  return { ensure, dialog }
}

export function KeyDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const health = useQuery({ queryKey: ['health'], queryFn: api.health })
  const [key, setKey] = useState('')
  const hint = health.data?.coordinator_key_hint
  return (
    <Dialog open={open} onClose={onClose} title="Coordinator key">
      <form onSubmit={(e) => { e.preventDefault(); coordinatorKey.set(key || hint || ''); onSaved() }} className="space-y-4">
        <p className="text-sm text-slate-600">Dispatching missions, receiving pledges, Night Watch and reset need the coordinator key. This is a demo guard, not real authentication.</p>
        <Field label="Key" htmlFor="ckey" hint={hint ? `Demo mode: the key is "${hint}" — leave blank to use it.` : undefined}>
          <Input id="ckey" value={key} placeholder={hint ?? ''} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
        </Field>
        <Button type="submit" className="w-full">Continue</Button>
      </form>
    </Dialog>
  )
}

export const onKeyError = (e: Error & { status?: number }) => { if (e.status === 401) coordinatorKey.clear() }

function DemoBanner() {
  const qc = useQueryClient()
  const toast = useToast()
  const { ensure, dialog } = useCoordinatorKeyPrompt()
  const reset = useMutation({
    mutationFn: api.reset,
    onSuccess: () => { qc.invalidateQueries(); toast('Demo data restored.') },
    onError: (e) => { onKeyError(e); toast(e.message, 'error') },
  })
  return (
    <div className="bg-navy text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 text-xs">
        <Info className="size-3.5 shrink-0 text-ember-200" aria-hidden />
        <span><b>Demo data · 8 Indian cities</b> · illustrative — hubs, volunteers and donors are fictional. Reports from anywhere in India work.</span>
        <button onClick={() => ensure(() => reset.mutate())} disabled={reset.isPending}
          className="ml-auto inline-flex min-h-7 items-center gap-1 rounded-md px-2 font-semibold text-ember-200 hover:bg-white/10">
          <RotateCcw className={cx('size-3.5', reset.isPending && 'animate-spin')} aria-hidden />Reset demo
        </button>
      </div>
      {dialog}
    </div>
  )
}

function Footer() {
  const health = useQuery({ queryKey: ['health'], queryFn: api.health, refetchInterval: 60_000 })
  const h = health.data
  const wx: Record<string, string> = { live: 'Open-Meteo live forecast', cached: 'cached forecast (Open-Meteo unreachable)', default: 'seasonal default 6 °C (forecast unavailable)' }
  return (
    <footer className="mt-16 border-t border-navy/10 bg-white/60">
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 text-sm text-slate-600 md:grid-cols-3">
        <div>
          <div className="flex items-center gap-2"><Logo className="size-6" /><span className="font-display text-lg font-bold text-navy">WarmConnect</span></div>
          <p className="mt-2">No one left out in the cold. Built on AWS — Lambda, API Gateway, DynamoDB, EventBridge Scheduler, SNS, S3 and Amplify.</p>
        </div>
        <div>
          <p className="font-semibold text-navy">System status</p>
          {health.isError ? <p className="mt-2 text-red-700">API unreachable — is the backend running?</p> : h ? (
            <ul className="mt-2 space-y-1">
              <li className="flex items-center gap-2"><span className="size-2 rounded-full bg-green-500" aria-hidden />API online · <Database className="size-3.5" aria-hidden />{h.store === 'dynamodb' ? 'Amazon DynamoDB' : 'in-memory store'}</li>
              <li className="flex items-center gap-2"><Sparkles className="size-3.5" aria-hidden />AI: {h.gemini_configured ? 'Google Gemini connected' : 'rules fallback (no Gemini key)'}</li>
              <li className="flex items-center gap-2"><Cloud className="size-3.5" aria-hidden />Weather: {wx[h.weather_source] ?? 'loading'}</li>
              <li className="flex items-center gap-2"><Megaphone className="size-3.5" aria-hidden />Alerts: {h.notifier === 'sns' ? 'Amazon SNS email' : 'local outbox'}</li>
            </ul>
          ) : <p className="mt-2">Checking…</p>}
        </div>
        <div>
          <p className="font-semibold text-navy">Credits</p>
          <p className="mt-2">Map data © OpenStreetMap contributors · weather by <a className="underline" href="https://open-meteo.com" target="_blank" rel="noreferrer">Open-Meteo</a> (CC BY 4.0) · AI by Google Gemini.</p>
          <p className="mt-2 text-xs">{h?.disclaimer}</p>
        </div>
      </div>
    </footer>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-[3000] focus:m-2 focus:rounded-lg focus:bg-white focus:p-2">Skip to content</a>
      <DemoBanner />
      <NavBar />
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
      <Footer />
    </div>
  )
}
