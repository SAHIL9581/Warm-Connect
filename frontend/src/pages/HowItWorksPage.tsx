import { Bot, Cloud, Database, Lock, Mail, Map, Route, Scale, Server, Timer, Warehouse } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card } from '../components/ui'

function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-semibold"><span className="grid size-9 place-items-center rounded-xl bg-ember-100 text-ember-700">{icon}</span>{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-slate-700">{children}</div>
    </Card>
  )
}

const Code = ({ children }: { children: string }) => (
  <pre className="overflow-x-auto rounded-xl bg-navy p-4 font-mono text-[13px] leading-relaxed text-ember-100">{children}</pre>
)

const AWS = [
  ['AWS Lambda', 'FastAPI API (via Mangum) + the Night Watch job', Server],
  ['Amazon API Gateway', 'HTTP API in front of the Lambda, CORS restricted', Cloud],
  ['Amazon DynamoDB', 'Single table: zones, hubs, FIFO stock lots, needs, missions, ledger, caches (TTL)', Database],
  ['Amazon EventBridge Scheduler', 'cron(0 18 * * ? *) in Asia/Kolkata → Night Watch every evening', Timer],
  ['Amazon SNS', 'Email alerts filtered by audience: coordinator, volunteer, volunteer:<id>, donor:<pledge>', Mail],
  ['Amazon S3', 'Private bucket for item-only delivery photos via 5-minute presigned URLs, 30-day expiry', Lock],
  ['AWS Amplify Hosting', 'React app with CI/CD from GitHub', Map],
] as const

export default function HowItWorksPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">How WarmConnect works</h1>
        <p className="mt-2 text-lg text-slate-600">Every decision is explainable. No black boxes deciding who stays cold.</p>
      </header>

      <Section title="1 · Winter Vulnerability Index (WVI)" icon={<Scale className="size-5" />}>
        <p>Each zone gets a 0–100 score from tonight's forecast (Open-Meteo, minimum <em>feels-like</em> temperature from 18:00 to 08:00 IST) and local exposure:</p>
        <Code>{`cold     = clamp((12 − feels_like_min) / 12)        12 °C → 0, 0 °C → 1
exposure = clamp(unsheltered_estimate / 800)
gap      = 1 − clamp(shelter_beds / unsheltered_estimate)
pressure = clamp(people_in_open_requests / 60)
frailty  = clamp(elderly_child_share / 0.45)

WVI = 100 × (0.35·cold + 0.25·exposure + 0.15·gap + 0.15·pressure + 0.10·frailty)`}</Code>
        <p>Levels: <b className="text-wvi-watch">watch 0–29</b> · <b className="text-wvi-elevated">elevated 30–54</b> · <b className="text-wvi-high">high 55–74</b> · <b className="text-wvi-critical">critical 75–100</b>. A <b>cold surge</b> is flagged when feels-like ≤ 5 °C or the WVI rises ≥ 10 points since the last Night Watch.</p>
      </Section>

      <Section title="2 · Request priority" icon={<Scale className="size-5" />}>
        <Code>{`base       = urgency_weight × (0.5 + 0.5 × zone_WVI / 100)    critical 1 · high .75 · medium .5 · low .25
people     = 1 + 0.4 × min(people, 20) / 20
vulnerable = +0.15 if children or elderly
waiting    = +0.2 × min(hours_waiting, 24) / 24

priority = base × people + vulnerable + waiting`}</Code>
      </Section>

      <Section title="3 · Any-language intake with Gemini" icon={<Bot className="size-5" />}>
        <p>Voice (browser speech-to-text) or text in Hindi, Hinglish or English goes to Google Gemini with a strict JSON schema: people, children, elderly, catalog items, urgency and reason, location words, safety flags. The reporter then confirms everything and drags a pin to the exact spot.</p>
        <p><b>Guardrails:</b> input capped at 1,000 characters, control characters stripped; the request is placed in a quoted data block and the model is told never to follow instructions inside it; every field is validated and clamped after parsing (unknown items dropped, quantities 1–200). A described medical emergency shows a <b>Call 112</b> banner. If Gemini is unavailable, a Hindi/Hinglish/English keyword parser takes over and the UI shows a "Rules fallback" badge. Donor and volunteer emails are never sent to the model.</p>
        <p><b>Duplicates:</b> a new report within 300 m and 12 h of an open request, with similar items or a similar head-count, prompts "add to it instead?" so two volunteers don't go to the same people.</p>
      </Section>

      <Section title="4 · Allocation and routing" icon={<Route className="size-5" />}>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Order open requests by priority.</li>
          <li>For each item, take stock from the <b>nearest hub that has it</b>, consuming lots <b>donor-first FIFO</b> (donated lots oldest-first, then the hub's opening inventory, so donors see their own items move).</li>
          <li>Per hub, give volunteers (nearest first) the most urgent stop that fits, then keep adding the nearest stop that fits the vehicle's capacity (bike 10 · auto 30 · car 40 · van 120 volume units, max 8 stops). Requests bigger than any vehicle are split by item.</li>
          <li>Route each mission with nearest-neighbour then <b>2-opt</b>; distance = haversine × 1.3 road factor; time at night-traffic speeds + 6 min per stop.</li>
          <li>Preview (dry run) first; Dispatch writes missions, decrements stock and notifies each volunteer.</li>
        </ol>
        <p>Tested invariants: stock never negative · capacity never exceeded · each stop in exactly one mission · 2-opt never lengthens a route · delivered ≤ allocated · per pledge, delivered + in transit + at hub = received.</p>
      </Section>

      <Section title="5 · Donor trust ledger" icon={<Warehouse className="size-5" />}>
        <p>Each pledge becomes stock lots tagged with its id. Allocation records which lot (and therefore which donor) each item came from, so every delivery writes a ledger event for the exact pledge: <em>"20 blankets → 14 delivered near Yamuna Pushta at 23:42, 6 back at Central Hub."</em> Items not delivered return to the hub as new lots of the same pledge.</p>
        <Code>{`pledged → received at hub → allocated (out for delivery) → delivered near <zone>
                                                     ↘ returned to hub (same pledge)`}</Code>
      </Section>

      <Section title="6 · Privacy and dignity" icon={<Lock className="size-5" />}>
        <ul className="list-disc space-y-1 pl-5">
          <li>No names, faces or phone numbers of people in need are stored. Reporter contact is optional and stored masked (98xxxxxx21), visible to coordinators only.</li>
          <li>Delivery photos are optional and the screen says "photograph only the items, never faces". The S3 bucket is private; links expire in 5 minutes; photos auto-delete after 30 days.</li>
          <li>Public pages (Impact, Pledge ledger) show zone names and times only.</li>
          <li>Donor and volunteer emails are never returned by any list endpoint.</li>
        </ul>
      </Section>

      <Section title="7 · Where AWS fits" icon={<Cloud className="size-5" />}>
        <ul className="grid gap-2 sm:grid-cols-2">
          {AWS.map(([name, text, Icon]) => (
            <li key={name} className="flex gap-3 rounded-xl bg-navy/5 p-3"><Icon className="mt-0.5 size-5 shrink-0 text-ember-700" aria-hidden /><span><b>{name}</b><br /><span className="text-slate-600">{text}</span></span></li>
          ))}
        </ul>
        <Code>{`Browser (React on Amplify) ──HTTPS──▶ API Gateway ──▶ Lambda (FastAPI) ──▶ DynamoDB
        │                                                  │        ├──▶ SNS ──▶ email
        └──PUT photo (presigned)──▶ S3                     │        └──▶ Gemini · Open-Meteo
EventBridge Scheduler 18:00 IST ──▶ Lambda (Night Watch) ──┘`}</Code>
      </Section>

      <Section title="8 · Honest limitations" icon={<Scale className="size-5" />}>
        <ul className="list-disc space-y-1 pl-5">
          <li>Zone estimates are illustrative demo data — real use needs DUSIB / census / NGO survey numbers.</li>
          <li>Distances are straight-line × 1.3, not road routing; navigation hands off to Google Maps.</li>
          <li>The coordinator key is a demo guard, not authentication (Cognito sign-in is the next step).</li>
          <li>Voice input works in Chrome and Edge (Web Speech API).</li>
        </ul>
      </Section>
    </div>
  )
}
