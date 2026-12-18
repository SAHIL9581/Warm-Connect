import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { Skeleton, ToastProvider } from './components/ui'
import { CityContext } from './hooks/useCity'
import { LangContext, type Lang } from './i18n'
import HomePage from './pages/HomePage'

const ReportPage = lazy(() => import('./pages/ReportPage'))
const DonatePage = lazy(() => import('./pages/DonatePage'))
const PledgePage = lazy(() => import('./pages/PledgePage'))
const VolunteerPage = lazy(() => import('./pages/VolunteerPage'))
const MissionPage = lazy(() => import('./pages/MissionPage'))
const CoordinatorPage = lazy(() => import('./pages/CoordinatorPage'))
const ImpactPage = lazy(() => import('./pages/ImpactPage'))
const HowItWorksPage = lazy(() => import('./pages/HowItWorksPage'))
const NotFound = lazy(() => import('./pages/NotFound'))

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

export default function App() {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('wc_lang') === 'hi' ? 'hi' : 'en'))
  const setLang = (l: Lang) => { localStorage.setItem('wc_lang', l); setLangState(l) }
  const [city, setCityState] = useState(() => localStorage.getItem('wc_city') ?? '')
  const setCity = useCallback((c: string) => { localStorage.setItem('wc_city', c); setCityState(c) }, [])
  return (
    <LangContext.Provider value={{ lang, setLang }}>
    <CityContext.Provider value={{ city, setCity }}>
      <ToastProvider>
        <ScrollTop />
        <AppShell>
          <Suspense fallback={<div className="space-y-4"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-96" /></div>}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/report" element={<ReportPage />} />
              <Route path="/donate" element={<DonatePage />} />
              <Route path="/pledge/:id" element={<PledgePage />} />
              <Route path="/volunteer" element={<VolunteerPage />} />
              <Route path="/mission/:id" element={<MissionPage />} />
              <Route path="/coordinate" element={<CoordinatorPage />} />
              <Route path="/impact" element={<ImpactPage />} />
              <Route path="/how-it-works" element={<HowItWorksPage />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </AppShell>
      </ToastProvider>
    </CityContext.Provider>
    </LangContext.Provider>
  )
}
