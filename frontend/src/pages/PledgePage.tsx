import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, MapPin, Warehouse } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { ItemChips, LedgerTimeline, StatusChip } from '../components/domain'
import { onKeyError, useCoordinatorKeyPrompt } from '../components/layout/AppShell'
import { Button, Card, ErrorState, Skeleton, cx, useToast } from '../components/ui'
import { api } from '../lib/api'
import { dateTimeIST } from '../lib/format'

const STEPS = ['Pledged', 'Received at hub', 'Out for delivery', 'Delivered']

export default function PledgePage() {
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const toast = useToast()
  const { ensure, dialog } = useCoordinatorKeyPrompt()
  const q = useQuery({ queryKey: ['pledge', id], queryFn: () => api.pledge(id), refetchInterval: 15_000 })
  const receive = useMutation({
    mutationFn: () => api.receivePledge(id),
    onSuccess: (v) => { qc.setQueryData(['pledge', id], v); qc.invalidateQueries({ queryKey: ['hubs'] }); toast('Marked as received at the hub.') },
    onError: (e) => { onKeyError(e); toast(e.message, 'error') },
  })

  if (q.isLoading) return <div className="space-y-4"><Skeleton className="h-12 w-2/3" /><Skeleton className="h-80" /></div>
  if (q.isError) return <ErrorState error={q.error} retry={q.refetch} />
  const { pledge, hub, events, totals, zones_reached } = q.data!
  const allocatedEver = events.some((e) => e.kind === 'allocated')
  const step = totals.delivered > 0 ? 3 : allocatedEver ? 2 : totals.received > 0 ? 1 : 0
  const ring = [
    { name: 'Delivered', value: totals.delivered, color: '#16a34a' },
    { name: 'In transit', value: totals.in_transit, color: '#7c3aed' },
    { name: 'At hub', value: totals.at_hub, color: '#2563eb' },
    { name: 'Awaiting drop-off', value: totals.awaiting_dropoff, color: '#cbd5e1' },
  ].filter((r) => r.value > 0)
  const deliveredPct = totals.pledged ? Math.round((totals.delivered / totals.pledged) * 100) : 0

  const share = async () => {
    await navigator.clipboard?.writeText(window.location.href).catch(() => {})
    toast('Link copied — share your impact.')
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end gap-4">
        <div className="mr-auto">
          <p className="text-sm font-semibold text-ember-700">Trust ledger · pledge {pledge.id}</p>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">{pledge.donor_display_name}'s warmth, traced</h1>
          <p className="mt-1 text-slate-600">Pledged {dateTimeIST(pledge.created_at)} IST · <Warehouse className="inline size-4" aria-hidden /> {hub?.name}</p>
        </div>
        <StatusChip status={pledge.status} />
        <Button variant="secondary" onClick={share}><Copy className="size-4" />Share</Button>
      </header>

      <Card className="p-4 sm:p-6">
        <ol className="grid grid-cols-4 gap-2" aria-label="Pledge progress">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-col items-center gap-2 text-center" aria-current={i === step ? 'step' : undefined}>
              <span className={cx('grid size-9 place-items-center rounded-full text-sm font-bold',
                i <= step ? 'bg-ember-600 text-white' : 'bg-navy/10 text-slate-500')}>{i < step ? <Check className="size-5" /> : i + 1}</span>
              <span className={cx('text-xs font-semibold sm:text-sm', i <= step ? 'text-navy' : 'text-slate-400')}>{s}</span>
            </li>
          ))}
        </ol>
        {pledge.status === 'pledged' && (
          <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl bg-ember-50 p-3 ring-1 ring-ember-200">
            <p className="flex-1 text-sm">Drop your items at <b>{hub?.name}</b> ({hub?.open_hours}). The hub team marks them received.</p>
            <Button size="sm" variant="dark" loading={receive.isPending} onClick={() => ensure(() => receive.mutate())}>Mark received (hub staff)</Button>
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <Card className="p-4 sm:p-6">
          <h2 className="font-display text-lg font-semibold">Where your items are</h2>
          <div className="relative h-56">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={ring} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="95%" paddingAngle={2} stroke="none" isAnimationActive={false}>
                  {ring.map((r) => <Cell key={r.name} fill={r.color} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
              <div><div className="text-3xl font-bold tabular-nums">{deliveredPct}%</div><div className="text-xs text-slate-500">delivered</div></div>
            </div>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
            {ring.map((r) => (
              <div key={r.name} className="flex items-center gap-2"><span className="size-3 rounded-full" style={{ background: r.color }} aria-hidden />
                <dt className="text-slate-600">{r.name}</dt><dd className="ml-auto font-bold tabular-nums">{r.value}</dd></div>
            ))}
          </dl>
          <h3 className="mb-2 mt-5 text-sm font-semibold">Pledged</h3>
          <ItemChips items={pledge.items} />
          {zones_reached.length > 0 && (
            <>
              <h3 className="mb-2 mt-5 text-sm font-semibold">Zones reached</h3>
              <div className="flex flex-wrap gap-1.5">
                {zones_reached.map((z) => <span key={z} className="inline-flex items-center gap-1 rounded-lg bg-green-50 px-2 py-1 text-xs font-semibold text-green-800 ring-1 ring-green-200"><MapPin className="size-3" aria-hidden />{z}</span>)}
              </div>
            </>
          )}
        </Card>
        <Card className="p-4 sm:p-6">
          <h2 className="mb-4 font-display text-lg font-semibold">Timeline</h2>
          <LedgerTimeline events={events} />
          <p className="mt-2 text-xs text-slate-500">Zone names and times only — exact locations of people are never shown publicly. Updates every 15 seconds.</p>
        </Card>
      </div>
      {dialog}
    </div>
  )
}
