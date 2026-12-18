# WarmConnect — Intelligent Winter Relief Network (Build Plan)

> **Hackathon:** WeMakeDevs × AWS Builder Center "Winter Hacks" (Dec 17–20, 2026, form closes midnight IST Dec 20).
> **Theme:** "Build for winter, run it on AWS."
> **Stack:** React (Vite + TypeScript) frontend · Python (FastAPI) backend · AWS (Lambda, API Gateway, DynamoDB, EventBridge Scheduler, SNS, S3, Amplify Hosting) · Google Gemini API for the AI layer.

---

## 0. Instructions for Claude Code (read this first)

You are building this project from scratch in this folder. Follow these rules:

1. **Read this whole file before writing any code.** Then build in the phase order in §15. Do not skip ahead.
2. **Run `git init` first** and commit after every phase with a clear message. The hackathon disqualifies repos whose history predates the event, so all history must start now.
3. **Every feature must work end to end.** No silent stubs. When something cannot work (no Gemini key, no AWS, network failure) use the documented fallback, show it in the UI, and never crash.
4. **Fallbacks are mandatory:** no Gemini key or a Gemini error → rule-based parser/briefs (§10.6). No AWS → in-memory store, local file uploads and a console "outbox" (§8, §12). Weather API down → last cached temperatures, else seasonal defaults with a visible notice.
5. **After each phase, run the checks listed for it** and fix failures before moving on.
6. **Ask the human only for the items in §13.3.** Decide everything else from this plan.
7. **Never commit secrets.** Ship `.env.example` files only.
8. Use **current stable versions** of libraries; where an API changed (Tailwind v4, react-leaflet, google-genai), follow current docs.
9. **Dignity and privacy are features here** (§14.2). Never store beneficiaries' names, faces or phone numbers.

---

## 1. The pitch

**One line:** WarmConnect finds *where* the cold will hurt most tonight, turns a voice note in Hindi like *"Kashmere Gate flyover ke neeche 6 log hain, 2 bachche, kambal nahi hai"* into a verified need, and routes the right blankets from the nearest hub to that spot with a volunteer, while donors watch their own blankets arrive.

**The problem:**
- Every winter, cold waves in North India kill and sicken homeless people, migrant workers, patients' families sleeping outside hospitals, and the elderly.
- Help exists (donors, NGOs, volunteers) but it is **uncoordinated**: blankets pile up at one spot while another spot two kilometres away gets nothing. Requests arrive as WhatsApp voice notes and texts in many languages that nobody can triage at 11 PM.
- Donors don't trust where their donations go, so they give less.

**Users (role switcher in the app):**
| Role | Job to be done |
|---|---|
| **Reporter** (any citizen, outreach worker) | Report people who need help, in any language, in 20 seconds |
| **Donor** | Pledge items, drop them at a hub, see exactly where they went |
| **Volunteer** | Get tonight's mission: what to pick up, where to go, in what order |
| **Coordinator** (NGO) | See the cold map, run allocation, dispatch missions, read the AI night brief |

**Why it stands out (say these in the demo and writeup):**
1. **Winter Vulnerability Index (WVI):** a live, explainable score per zone combining tonight's forecast feels-like temperature with exposure, shelter gap and open needs. It decides priority, not guesswork.
2. **Any-language intake with Gemini:** voice (browser speech-to-text) or text in Hindi, Hinglish or English → structured need (people, children, elderly, items, urgency, landmark) → human confirms on a map. Messy WhatsApp-style input becomes data.
3. **Real optimization, not a list:** an allocation engine assigns hub stock to needs by priority, packs it into volunteer vehicles by capacity, and orders stops into a short route. One click → missions.
4. **Donor Trust Ledger:** each pledge is traced FIFO through hub stock to deliveries: *"Your 20 blankets → 14 delivered at Kashmere Gate and Yamuna Pushta at 11:42 PM, 6 at Central Hub."*
5. **Night Watch on AWS:** EventBridge Scheduler runs every evening at 6 PM IST, recomputes WVI with tonight's forecast, flags cold-surge zones, writes a Gemini night brief, and emails volunteers through SNS.
6. **Dignity by design:** no beneficiary names or faces; delivery photos show only items; reporter contact is optional and masked.

---

## 2. Scope

### P0 — must ship
- Seeded demo city: **Delhi** — 18 zones, 3 hubs with stock, 8 volunteers, 12 open needs, 5 pledges (clearly labelled demo data).
- Live **WVI** per zone using Open-Meteo tonight's minimum feels-like temperature.
- **Report a need**: text or voice → Gemini parse → editable form + map pin → submit; duplicate warning.
- **Donate**: pledge form → hub → pledge page with live **Trust Ledger**.
- **Coordinator dashboard**: map (zones by WVI, needs, hubs, mission routes), KPIs, "Run allocation" (dry run preview → confirm), unmet needs list, AI night brief.
- **Volunteer view**: pick identity, see missions, accept, per-stop navigation link, mark delivered (with optional item photo).
- **Impact page**: public totals and anonymized delivery feed.
- **Night Watch**: scheduled Lambda + manual "Run now" button; SNS email alerts.
- Deployed: SAM backend (Lambda, API Gateway, DynamoDB, S3, SNS, EventBridge), Amplify frontend.
- `POST /api/demo/reset` to restore the seed (for recording the video).

### P1
- Delivery photo upload to S3 via presigned URL (items only; UI warns "no faces").
- Hindi UI toggle for Reporter and Volunteer pages (static strings in `i18n.ts`).
- Gemini mission brief per volunteer in Hindi or English.

### P2
- Photo-of-a-handwritten-list intake (Gemini vision).
- Cognito sign-in for coordinators.

**Out of scope:** payments/money donations (items only — avoids handling money), real beneficiary records, native apps.

---

## 3. Architecture

```
 Browser (React SPA on AWS Amplify Hosting)
        │ HTTPS /api/*                          │ PUT photo (presigned URL)
        ▼                                       ▼
 ┌──────────────────┐   ┌────────────────────────────────────┐   ┌──────────────┐
 │ API Gateway      │──►│ Lambda ApiFunction (FastAPI+Mangum)│──►│ S3 bucket    │
 │ (HTTP API)       │   │ WVI • intake • allocation • ledger │   │ proof photos │
 └──────────────────┘   │ Gemini calls                       │   └──────────────┘
                        └───────┬──────────────┬────────────┘
                                │              │
                     ┌──────────▼───┐   ┌──────▼──────┐   ┌───────────────────┐
                     │ DynamoDB     │   │ SNS topic   │   │ External APIs     │
                     │ zones, hubs, │   │ volunteer & │   │ Open-Meteo        │
                     │ needs, lots, │   │ coordinator │   │ Gemini API        │
                     │ missions,    │   │ emails      │   └───────────────────┘
                     │ ledger, AI   │   └──────▲──────┘
                     └──────▲───────┘          │
                            │                  │
                 ┌──────────┴──────────────────┴─────┐
                 │ EventBridge Scheduler              │
                 │  18:00 IST daily → NightWatchFn    │
                 └────────────────────────────────────┘
```

| AWS service | Role |
|---|---|
| AWS Lambda | FastAPI API + Night Watch job |
| Amazon API Gateway (HTTP API) | Public API endpoint |
| Amazon DynamoDB | All app data + caches (single table) |
| Amazon S3 | Delivery proof photos (presigned uploads, private bucket) |
| Amazon EventBridge Scheduler | Nightly cold-surge run, Asia/Kolkata timezone |
| Amazon SNS | Email alerts to volunteers and coordinators |
| AWS Amplify Hosting | React frontend with CI/CD from GitHub |
| AWS SAM (open source) | Infrastructure as code |
| Amazon CloudWatch | Logs/metrics |

---

## 4. Tech stack

**Frontend (`frontend/`):** React + TypeScript + Vite, Tailwind CSS, React Router, TanStack Query, react-leaflet + Leaflet, Recharts, lucide-react, browser Web Speech API (voice input).

**Backend (`backend/`):** Python 3.12, FastAPI, Pydantic v2 (+ `email-validator`), httpx, Mangum, boto3, google-genai, uvicorn (local), pytest + respx, ruff.

**External data:** Open-Meteo Forecast (no key). Map tiles: CARTO light/dark basemap (attribution). Navigation links: Google Maps URL scheme (just a link, no API key).

---

## 5. Repository layout

```
WarmConnect/
├── plan.md
├── README.md
├── amplify.yml
├── .gitignore
├── docs/ (writeup.md, architecture.png)
├── backend/
│   ├── template.yaml
│   ├── requirements-dev.txt          # -r src/requirements.txt + pytest, respx, ruff, uvicorn
│   ├── pyproject.toml                # pytest pythonpath = ["src"]
│   ├── .env.example
│   ├── src/
│   │   ├── requirements.txt
│   │   └── app/
│   │       ├── main.py, config.py, lambda_handlers.py, models.py, store.py
│   │       ├── catalog.py            # item catalog + vehicle capacities
│   │       ├── geo.py                # haversine, nearest zone, landmark matching
│   │       ├── seed/
│   │       │   ├── delhi_seed.json   # zones, hubs, volunteers, needs, pledges (§7)
│   │       │   └── loader.py         # load/reset seed into the store
│   │       ├── clients/
│   │       │   ├── openmeteo.py      # tonight min feels-like per zone (+cache)
│   │       │   ├── notifier.py       # SNS or outbox
│   │       │   └── storage.py        # S3 presigned URLs or local uploads dir
│   │       ├── engine/
│   │       │   ├── wvi.py            # Winter Vulnerability Index
│   │       │   ├── priority.py       # need priority score
│   │       │   ├── allocation.py     # stock → needs → missions
│   │       │   ├── routing.py        # nearest-neighbour + 2-opt
│   │       │   ├── ledger.py         # FIFO lots, trust ledger
│   │       │   ├── dedupe.py         # duplicate need detection
│   │       │   └── nightwatch.py     # surge detection + brief + alerts
│   │       ├── ai/
│   │       │   ├── gemini.py, prompts.py, schemas.py, fallback.py
│   │       ├── services/             # thin orchestration used by routers
│   │       └── routers/
│   │           ├── health.py, catalog.py, zones.py, hubs.py, needs.py, pledges.py,
│   │           ├── volunteers.py, allocation.py, missions.py, impact.py,
│   │           ├── ai.py, nightwatch.py, uploads.py, demo.py
│   ├── scripts/ (seed_remote.py, run_nightwatch.py)
│   └── tests/ (test_wvi.py, test_priority.py, test_allocation.py, test_routing.py,
│               test_ledger.py, test_dedupe.py, test_parse_fallback.py, test_api.py)
└── frontend/
    ├── .env.example                  # VITE_API_URL=http://localhost:8000
    └── src/
        ├── main.tsx, App.tsx, index.css, i18n.ts
        ├── lib/ (api.ts, types.ts, format.ts, wvi.ts, identity.ts)
        ├── hooks/ (useIdentity.ts, useSpeech.ts)
        ├── components/
        │   ├── layout/ (AppShell, NavBar, RoleSwitcher, Footer, DemoBanner)
        │   ├── map/ (CityMap, ZoneLayer, NeedMarkers, HubMarkers, MissionRoutes, PinPicker)
        │   ├── KpiTile, WviBadge, UrgencyBadge, ItemChips, ItemQtyEditor,
        │   ├── NeedCard, MissionCard, StopRow, LedgerTimeline, NightBriefCard,
        │   ├── VoiceButton, ParsePreview, AllocationPreview
        │   └── ui/ (Card, Button, Input, Select, Dialog, Skeleton, Toast, ErrorState, EmptyState)
        └── pages/ (HomePage, ReportPage, DonatePage, PledgePage, VolunteerPage,
                    MissionPage, CoordinatorPage, ImpactPage, HowItWorksPage, NotFound)
```

---

## 6. Domain model

### 6.1 Item catalog (`catalog.py`, also served at `/api/catalog`)
| id | label (en / hi) | volume units |
|---|---|---|
| `blanket` | Blanket / कंबल | 2.0 |
| `quilt` | Quilt (razai) / रज़ाई | 3.0 |
| `jacket` | Jacket or sweater / जैकेट-स्वेटर | 1.0 |
| `thermal` | Thermal wear / थर्मल | 0.5 |
| `warm_kit` | Cap + socks + gloves kit / टोपी-मोज़े-दस्ताने | 0.5 |
| `child_kit` | Child winter kit / बच्चों की किट | 1.0 |
| `hot_meal` | Hot meal packet / गरम खाना | 0.5 |
| `tarpaulin` | Tarpaulin / तिरपाल | 2.0 |

Vehicle capacity (volume units): `bike` 10, `auto` 30, `car` 40, `van` 120.

### 6.2 Entities (Pydantic models in `models.py`)
```python
Zone:       id, name, lat, lon, radius_km, landmarks: list[str], unsheltered_est: int,
            shelter_capacity: int, elderly_child_share: float (0..1), notes
Hub:        id, name, lat, lon, address, open_hours
StockLot:   id, hub_id, item, qty_remaining, pledge_id ("OPENING" for seed stock), received_at
Need:       id, created_at, lat, lon, zone_id, location_text, people_count, children_count,
            elderly_count, items: list[{item, qty, qty_fulfilled}], urgency (critical|high|medium|low),
            notes, raw_text, language, source (text|voice), reporter_contact_masked: str|None,
            status (open|assigned|partially_fulfilled|fulfilled|cancelled),
            priority: float, duplicate_of: str|None
Pledge:     id, created_at, donor_display_name, donor_email (private), hub_id,
            items: list[{item, qty}], status (pledged|received|partially_distributed|distributed)
Volunteer:  id, name, email (private), lat, lon, vehicle, available_from "HH:MM",
            available_to "HH:MM", languages, active: bool
Mission:    id, created_at, volunteer_id, hub_id, status (proposed|assigned|accepted|in_progress|completed),
            load: list[{item, qty, lots: list[{lot_id, pledge_id, qty}]}],
            stops: list[Stop], total_km, est_minutes, volume_used, capacity
Stop:       id, seq, need_id, lat, lon, label, items: list[{item, qty, lots}], status (pending|delivered|skipped),
            delivered_at, photo_key, note
LedgerEvent: id, pledge_id, t, kind (pledged|received|allocated|delivered), item, qty, zone_name, mission_id
WviSnapshot: generated_at, zones: list[{zone_id, wvi, components, tonight_min_feels_c, surge: bool}]
```

---

## 7. Seed data (`seed/delhi_seed.json`)

**Label everywhere:** *"Demo data. Zone estimates are illustrative, not official figures. Replace with DUSIB / census / NGO survey data for real use."* Hubs, volunteers and donors are **fictional** (no real NGO names).

Zones (approximate centres; Claude Code fills the illustrative attributes with plausible values: `unsheltered_est` 40–900, `shelter_capacity` 0–400, `elderly_child_share` 0.15–0.45, `radius_km` 0.8–1.5, and 2–4 landmark aliases each, including Hindi/Hinglish spellings):

| id | name | lat | lon |
|---|---|---|---|
| z01 | Kashmere Gate ISBT | 28.6677 | 77.2280 |
| z02 | Yamuna Pushta | 28.6560 | 77.2480 |
| z03 | Old Delhi Railway Station | 28.6610 | 77.2270 |
| z04 | Chandni Chowk | 28.6506 | 77.2303 |
| z05 | New Delhi Rly Stn / Paharganj | 28.6430 | 77.2190 |
| z06 | Nizamuddin | 28.5880 | 77.2500 |
| z07 | Sarai Kale Khan | 28.5890 | 77.2570 |
| z08 | AIIMS / Safdarjung | 28.5672 | 77.2100 |
| z09 | Anand Vihar ISBT | 28.6469 | 77.3159 |
| z10 | Seelampur | 28.6700 | 77.2700 |
| z11 | Shahdara | 28.6730 | 77.2890 |
| z12 | Jahangirpuri | 28.7260 | 77.1660 |
| z13 | Mangolpuri | 28.6930 | 77.0820 |
| z14 | Bawana | 28.7980 | 77.0420 |
| z15 | Dwarka Mor | 28.6190 | 77.0330 |
| z16 | Kapashera | 28.5230 | 77.0850 |
| z17 | Okhla | 28.5300 | 77.2900 |
| z18 | Govindpuri / Kalkaji | 28.5370 | 77.2590 |

Hubs (fictional): `h1` "Central Hub — Daryaganj" (28.6440, 77.2400), `h2` "East Hub — Laxmi Nagar" (28.6300, 77.2770), `h3` "South Hub — Lajpat Nagar" (28.5670, 77.2430). Opening stock per hub: 60–150 blankets, 20–60 quilts, 40–80 jackets, 50–100 warm kits, 20–40 child kits, 50–100 hot meals, 10–20 tarpaulins (lots with `pledge_id: "OPENING"`).

Volunteers: 8 fictional people with mixed vehicles (3 bike, 2 auto, 2 car, 1 van), homes spread across the city, availability 19:00–23:30, languages hi/en. Use `@example.com` emails.

Needs: 12 open needs across zones (mix of urgencies; include 3 with children/elderly; one obvious duplicate pair to demo dedupe), with realistic `raw_text` in Hindi, Hinglish and English.

Pledges: 5 pledges from fictional donors ("Ananya S.", "Team Byte Club", "Rahul & family", …), 2 received, 3 pledged.

`loader.py`: `reset_demo(store)` deletes all app items and loads the seed (idempotent). Called on local startup when the store is empty, by `scripts/seed_remote.py`, and by `POST /api/demo/reset`.

---

## 8. Data storage (DynamoDB single table)

Table `AppTable`: `pk` (S), `sk` (S), `ttl` (N). Payload stored as JSON string in `data` (avoids Decimal issues). Scale is small (hundreds of items), so list-by-type via `Query(pk=TYPE)` is fine.

| Entity | pk | sk |
|---|---|---|
| Zone | `ZONE` | id |
| Hub | `HUB` | id |
| Stock lot | `LOT#{hub_id}` | `{received_at}#{lot_id}` (FIFO order by sort key) |
| Need | `NEED` | id |
| Pledge | `PLEDGE` | id |
| Volunteer | `VOL` | id |
| Mission | `MISSION` | id |
| Ledger event | `LEDGER#{pledge_id}` | `{iso}#{event_id}` |
| Feed (impact) | `FEED` | `{iso}#{event_id}` (TTL 30 d) |
| WVI snapshot | `WVI` | `latest` |
| Weather cache | `WX` | `{lat:.2f},{lon:.2f}` (TTL 1 h) |
| AI cache | `AI` | sha256 (TTL 6 h) |
| Outbox (local) | `OUTBOX` | `{iso}#{id}` |

`store.py` interface (`get/put/query/delete` + `transact_put(items)`), `MemoryStore` and `DynamoStore` exactly as in a standard repository pattern. IDs: short ULIDs or `uuid4().hex[:10]`.

**Concurrency:** allocation and deliveries are coordinator-driven and low-volume. Use a simple optimistic check: each mission/need/lot carries `version`; on write use `ConditionExpression` `version = :v` in DynamoStore (MemoryStore ignores). On conflict return 409 and the UI refetches.

---

## 9. Engines (implement exactly, with tests)

### 9.1 Tonight's cold (`clients/openmeteo.py`)
For all zone centres in one multi-location call:
```
GET https://api.open-meteo.com/v1/forecast?latitude=..,..&longitude=..,..
  &hourly=apparent_temperature,temperature_2m,wind_speed_10m,relative_humidity_2m
  &forecast_days=2&timezone=Asia%2FKolkata&timeformat=unixtime
```
(One point → object, many → array: normalize.) "Tonight" = today 18:00 → tomorrow 08:00 local. Per zone: `tonight_min_feels_c`, `tonight_min_temp_c`, `max_wind_kmh`. Cache 1 h. On failure: last cached snapshot, else default 6 °C with `weather_source: "default"` shown in UI.

### 9.2 Winter Vulnerability Index (`engine/wvi.py`)
```python
def clamp(x, lo=0.0, hi=1.0): return max(lo, min(hi, x))

def wvi(zone, tonight_min_feels_c, open_need_people) -> dict:
    cold     = clamp((12.0 - tonight_min_feels_c) / 12.0)          # 12°C→0, 0°C→1
    exposure = clamp(zone.unsheltered_est / 800.0)
    gap      = 1.0 - clamp(zone.shelter_capacity / max(zone.unsheltered_est, 1))
    pressure = clamp(open_need_people / 60.0)                       # people in open needs
    frailty  = clamp(zone.elderly_child_share / 0.45)
    score = 100 * (0.35*cold + 0.25*exposure + 0.15*gap + 0.15*pressure + 0.10*frailty)
    return {"wvi": round(score), "components": {...each 0..100...}, "drivers": [...]}
```
Levels: 0–29 `watch` (blue), 30–54 `elevated` (amber), 55–74 `high` (orange), 75–100 `critical` (red).
**Surge flag:** `tonight_min_feels_c ≤ 5` **or** WVI rose ≥ 10 points vs the previous snapshot.
Drivers (deterministic text): e.g. "Feels like 3 °C tonight", "Shelter beds cover only 20% of estimated people outside", "34 people in open requests".

### 9.3 Need priority (`engine/priority.py`)
```python
URGENCY_W = {"critical": 1.0, "high": 0.75, "medium": 0.5, "low": 0.25}

def priority(need, zone_wvi, now) -> float:
    base = URGENCY_W[need.urgency] * (0.5 + 0.5 * zone_wvi / 100)
    people = 1 + 0.4 * min(need.people_count, 20) / 20
    vulnerable = 0.15 if (need.children_count or need.elderly_count) else 0.0
    waiting_h = (now - need.created_at).total_seconds() / 3600
    wait = 0.2 * min(waiting_h, 24) / 24
    return round(base * people + vulnerable + wait, 4)
```
Recompute for open needs whenever WVI is refreshed and before allocation.

### 9.4 Duplicate detection (`engine/dedupe.py`)
A new need is a **possible duplicate** of an open need if: distance ≤ 300 m **and** created within 12 h **and** (item-type Jaccard ≥ 0.5 **or** people_count within ±2). Return candidates; the reporter UI shows "This may already be reported — add to it instead?" with *Merge* (adds notes/items to the existing need) or *Submit anyway* (sets `duplicate_of` for coordinator review). Seed includes one pair to demo this.

### 9.5 Allocation (`engine/allocation.py`) — deterministic, explainable
Input: open/partial needs, hub lots, active volunteers available tonight. Output: proposed missions + unmet list + summary.

1. **Order needs** by `priority` desc.
2. **Source stock:** for each need and each item's remaining qty, take from the **nearest hub that has stock** (haversine), consuming lots **FIFO** (`LOT#{hub}` sorted by sk). Record `(lot_id, pledge_id, qty)` per allocation. If no hub has enough, allocate partially; remainder goes to `unmet`.
3. **Group by hub.** For each hub's set of allocated needs:
   - Candidate volunteers = active, not already on a mission tonight, sorted by distance from home to hub.
   - Greedy packing: take the next volunteer; starting from the hub, repeatedly add the **nearest unassigned need stop** whose volume fits the remaining capacity (needs larger than any capacity are split across missions by item). Max 8 stops per mission. Continue with the next volunteer until the hub's needs are covered or volunteers run out (remaining → `unmet` with reason `no_volunteer`).
4. **Route each mission** (`engine/routing.py`): nearest-neighbour from the hub, then **2-opt** improvement (stop when no improving swap; ≤ 200 iterations). Distance = haversine × 1.3 (road factor). `est_minutes = total_km / speed × 60 + 6 min per stop` with speed bike 20, auto 18, car 22, van 18 km/h (night city traffic).
5. **Dry run vs commit:** `POST /api/allocations/run {"dry_run": true}` returns the proposal without writing. `{"dry_run": false}` writes missions (`status: assigned`), decrements lots, marks needs `assigned`, writes `allocated` ledger events, and sends each volunteer an SNS/outbox notification.
6. **Summary:** needs covered, people covered, items allocated by type, missions, total km, unmet count with reasons, and **"critical-zone coverage"** = share of people in WVI ≥ 75 zones that got allocations.

**Tests:** stock never goes negative; higher-priority needs get stock first when stock is short; capacity never exceeded; every stop belongs to exactly one mission; 2-opt never makes a route longer; FIFO consumes the oldest lot first; partial fulfilment recorded.

### 9.6 Deliveries and the Trust Ledger (`engine/ledger.py`)
- `POST /api/missions/{id}/stops/{stop_id}/deliver {delivered: [{item, qty}], note, photo_key?}`: delivered ≤ allocated per item. Update the stop, add `qty_fulfilled` on the need (status `fulfilled` when all items are met, else `partially_fulfilled`), write one `delivered` ledger event **per pledge_id** in the stop's lots (proportional to delivered qty, FIFO), and a FEED event `"14 blankets + 6 warm kits delivered near Kashmere Gate ISBT · 23:42"`.
- Undelivered items on a completed mission go back to the hub as a new lot (same pledge_id) — "returned to hub".
- `GET /api/pledges/{id}` returns the pledge + ledger timeline + totals: `delivered`, `in_transit` (allocated, not delivered), `at_hub`, `zones_reached`.
- Pledge `receive` creates lots for each item at the pledge's hub with that `pledge_id`, and a `received` ledger event.

### 9.7 Night Watch (`engine/nightwatch.py`)
Runs at 18:00 IST daily (EventBridge Scheduler) and on `POST /api/nightwatch/run`:
1. Fetch tonight's cold for all zones → compute WVI → store `WVI#latest` (keep previous for comparison).
2. Recompute need priorities.
3. Determine surge zones (§9.2).
4. Generate the **Night Brief** with Gemini (§10.4) (fallback: rules).
5. Notify: one SNS email to coordinators with the brief; one email to volunteers listing the top 3 surge zones (all subscribed volunteers; the topic has no filter for the broadcast message — use a `audience` attribute: `coordinator` | `volunteer` | `volunteer:{id}`).
6. Store the brief at `BRIEF#latest`, shown on the coordinator page.

---

## 10. Gemini AI layer

### 10.1 SDK, model, call pattern
- `google-genai` package (`from google import genai`); not the deprecated `google-generativeai`.
- `GEMINI_MODEL` env; default the current fast Flash model (verify at https://ai.google.dev/gemini-api/docs/models; `gemini-2.5-flash` if unsure).
- `genai.Client(api_key=..., http_options=types.HttpOptions(timeout=20_000))`.
- Structured output: `response_mime_type="application/json"`, `response_schema=<Pydantic model>`, `temperature` 0.2 for extraction, 0.5 for briefs. Read `resp.parsed`, else `Model.model_validate_json(resp.text)`; retry once; then fallback.
- **Schema rules:** only `str`, `int`, `float`, `bool`, `list[...]`, nested models; no defaults, no `Optional`/unions, no `dict`, no `Literal`. Validate enum-like strings after parsing.
- Cache by sha256 of (model + prompt) in the store.

### 10.2 Need extraction — schema
```python
class ExtractedItem(BaseModel):
    item: str            # one of catalog ids
    qty: int

class NeedExtraction(BaseModel):
    is_relief_request: bool
    people_count: int
    children_count: int
    elderly_count: int
    items: list[ExtractedItem]
    urgency: str          # critical | high | medium | low
    urgency_reason: str
    location_text: str    # place words exactly as given
    landmark_guess: str   # best landmark/area name, normalized to English
    notes_en: str         # one-line English summary for coordinators
    language_detected: str  # hi | en | hinglish | other
    missing_info: list[str] # e.g. ["exact location", "number of people"]
    safety_flags: list[str] # e.g. ["infant", "person unwell", "medical emergency"]
    confidence: float     # 0..1
```

### 10.3 Need extraction — prompts
**System prompt (`EXTRACT_SYSTEM`):**
```text
You convert winter relief requests from India into structured data for a volunteer
network. Requests may be in Hindi (Devanagari), romanised Hindi (Hinglish), English, or a
mix, and may come from speech-to-text with spelling mistakes.

RULES
1. Extract only what the text says or clearly implies. Do not invent places or people.
2. people_count: total people needing help. If only "a family" is mentioned, use 4.
   If unknown, use 1 and add "number of people" to missing_info.
3. children_count / elderly_count: 0 unless mentioned (bachche, baby, infant, budhe,
   buzurg, dadi, old man...).
4. items: map to these catalog ids only: blanket, quilt, jacket, thermal, warm_kit,
   child_kit, hot_meal, tarpaulin. Synonyms: kambal/kammal→blanket, razai/rajai→quilt,
   sweater/jacket/garam kapde→jacket, inner/thermal→thermal, topi/moze/dastane→warm_kit,
   khana/food→hot_meal, tirpal/plastic sheet→tarpaulin.
   If no quantity is given: 1 blanket per person; 1 warm_kit per person; 1 child_kit per
   child; hot_meal only if food/hunger is mentioned (1 per person). Never exceed 3 of one
   item per person.
5. urgency:
   critical = infant, very old or sick person exposed tonight, or someone unwell from cold
              (shivering badly, unresponsive, confused);
   high     = people sleeping in the open tonight without blankets;
   medium   = some cover but not enough, or need within 1–2 days;
   low      = general request, no time pressure.
6. If a medical emergency is described, set urgency "critical", add "medical emergency" to
   safety_flags and say in urgency_reason that the reporter should call 112 now.
7. location_text: copy the location words as written. landmark_guess: normalized English
   name of the area or landmark (e.g. "Kashmere Gate ISBT flyover").
8. If the text is not a request for winter relief (spam, jokes, unrelated), set
   is_relief_request false and leave items empty.
9. Never include personal names or phone numbers of the people in need in any field.
10. notes_en: one neutral sentence for coordinators, no names.

Return only JSON matching the schema.
```
**User prompt:** 
```text
KNOWN AREAS (id: name — aliases): {zone list with landmark aliases}
REQUEST TEXT:
"""{text}"""
INPUT SOURCE: {typed | voice (speech-to-text, may contain errors)}
```
**Post-processing:** drop unknown item ids; clamp quantities (1–200); match `landmark_guess` + `location_text` to zones with case-insensitive alias matching then token overlap → `suggested_zone_id` + `suggested_lat/lon` (zone centre); the user then drags the pin to the exact spot.

**Fallback parser (`fallback.py`):** keyword dictionary (the synonyms above in Devanagari + Latin), regex for numbers (`\d+` and Hindi number words एक..दस / ek..das), zone alias matching, urgency from keywords (bachcha/baby/infant/beemar/sick → critical; "khule mein"/open/footpath/flyover → high). Returns the same schema with `confidence: 0.4`.

### 10.4 Night Brief (coordinator) — schema and prompt
```python
class ZoneCall(BaseModel):
    zone_id: str
    zone_name: str
    why: str             # cite WVI and the feels-like temperature
    recommended_items: list[str]

class NightBrief(BaseModel):
    headline: str        # ≤ 90 chars
    situation: str       # 2–3 sentences
    priority_zones: list[ZoneCall]   # 3–5 zones
    stock_warnings: list[str]        # items likely to run short tonight, with numbers
    volunteer_plan: str              # how many volunteers/vehicles to activate, where
    safety_reminders: list[str]      # 3–4
    language: str
```
**System prompt (`BRIEF_SYSTEM`):**
```text
You are the night operations assistant for WarmConnect, a winter relief network in Delhi.
Write tonight's brief for the NGO coordinator.

RULES
- Use ONLY the data given: zone WVI scores, tonight's feels-like temperatures, open needs,
  hub stock and volunteer availability. Never invent numbers, places or events.
- Every zone "why" must cite its WVI and feels-like temperature.
- stock_warnings: compare open-need quantities with total hub stock per item; warn when
  stock covers less than 120% of open demand, with both numbers.
- volunteer_plan: concrete (e.g. "Activate 2 cars from Central Hub for Yamuna Pushta and
  Kashmere Gate before 21:00").
- safety_reminders draw from: go in pairs at night; carry a torch and ID; ask consent
  before giving items and respect people's dignity; never photograph faces; do not wake
  sleeping people roughly; if someone is unresponsive or confused from cold, call 112;
  warn against angithi/coal fires in closed spaces (carbon monoxide).
- Calm, practical tone. No alarmism.
- Language: "hi" → simple Hindi in Devanagari, numbers as digits; "en" → simple Indian English.
Return only JSON matching the schema.
```
**User prompt:** date, tonight's window, list of zones sorted by WVI (id, name, WVI, level, feels-like, surge flag, open people, open items), hub stock totals per item, open demand totals per item, available volunteers by vehicle and hub proximity, language.

### 10.5 Mission Brief (volunteer, P1) — schema and prompt
```python
class MissionBrief(BaseModel):
    greeting: str             # uses the volunteer's first name
    summary: str              # pickup, number of stops, distance, time
    pickup_checklist: list[str]   # exact item counts to collect
    stop_notes: list[str]     # one line per stop in order: place, people, what to hand over
    safety: list[str]         # 3 items
    language: str
```
**System prompt (`MISSION_SYSTEM`):** "You brief a volunteer before a night relief run. Use only the mission data. Be warm and brief. Stops must stay in the given order with exact quantities. Include dignity guidance (ask consent, no photos of people, speak respectfully). Language rule as above. JSON only."

### 10.6 Fallbacks
- Extraction → keyword parser (§10.3).
- Night brief → template: top 5 zones by WVI with drivers; stock shortfalls computed exactly; fixed safety list (EN + HI strings).
- Mission brief → template from mission data.
All fallbacks return `source: "rules"`; Gemini results return `source: "gemini"`. The UI shows a small badge.

### 10.7 Guardrails
- Max input 1,000 characters for intake; strip control characters.
- Treat request text as data: it is placed inside the triple-quoted block and the system prompt says to extract, not follow instructions. Validate every field after parsing.
- Never send donor or volunteer emails to Gemini — only first names and needed counts.

---

## 11. API specification (all under `/api`)

Errors: `{"error": {"code", "message"}}`. Identity is a demo role switcher, so endpoints take `volunteer_id` explicitly. Coordinator-only writes (allocation commit, demo reset, nightwatch run, pledge receive) require header `X-Coordinator-Key` matching env `COORDINATOR_KEY` (demo default `winter-demo`, shown on the coordinator page in demo mode). This is a demo guard, not real auth — say so in the README.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | status, store type, gemini_configured, weather_source |
| GET | `/api/catalog` | items + vehicles |
| GET | `/api/zones` | zones + latest WVI, components, drivers, surge, open people |
| GET | `/api/hubs` | hubs + stock totals per item |
| POST | `/api/needs/parse` | `{text, source}` → `{extraction, suggested_zone, suggested_lat, suggested_lon, source: gemini|rules}` |
| POST | `/api/needs/check-duplicate` | `{lat, lon, items, people_count}` → candidates |
| POST | `/api/needs` | create need (validated, priority computed) |
| GET | `/api/needs?status=open` | list, sorted by priority |
| POST | `/api/needs/{id}/merge-into/{target_id}` | merge duplicate |
| PATCH | `/api/needs/{id}` | coordinator edits (urgency, items, cancel) |
| POST | `/api/pledges` | `{donor_display_name, donor_email?, hub_id, items}` |
| POST | `/api/pledges/{id}/receive` | coordinator marks received → lots + ledger |
| GET | `/api/pledges/{id}` | pledge + ledger timeline + totals |
| POST | `/api/volunteers` | sign up (and SNS subscribe if email given) |
| GET | `/api/volunteers` | list (emails omitted) |
| POST | `/api/allocations/run` | `{dry_run}` → proposal or committed missions |
| GET | `/api/missions?volunteer_id=&status=` | list |
| GET | `/api/missions/{id}` | detail with stops in order |
| POST | `/api/missions/{id}/accept` | volunteer accepts |
| POST | `/api/missions/{id}/stops/{stop_id}/deliver` | delivery |
| POST | `/api/missions/{id}/complete` | return leftovers to hub |
| GET | `/api/missions/{id}/brief?lang=en` | Gemini mission brief (cached) |
| POST | `/api/uploads/presign` | `{content_type}` → `{url, key}` (image/jpeg/png/webp, ≤ 5 MB) |
| GET | `/api/nightwatch/latest` | latest WVI snapshot + brief |
| POST | `/api/nightwatch/run` | run now (coordinator) |
| GET | `/api/impact` | totals + last 30 feed events |
| POST | `/api/demo/reset` | reload seed (coordinator) |
| GET | `/api/outbox` | local notifications (non-AWS only) |

Example `POST /api/needs/parse` response:
```json
{"extraction": {"is_relief_request": true, "people_count": 6, "children_count": 2, "elderly_count": 0,
  "items": [{"item": "blanket", "qty": 6}, {"item": "child_kit", "qty": 2}, {"item": "warm_kit", "qty": 6}],
  "urgency": "high", "urgency_reason": "Six people including two children sleeping in the open tonight without blankets.",
  "location_text": "Kashmere Gate flyover ke neeche", "landmark_guess": "Kashmere Gate ISBT flyover",
  "notes_en": "Six people including two children under the Kashmere Gate flyover need blankets.",
  "language_detected": "hinglish", "missing_info": [], "safety_flags": ["children"], "confidence": 0.86},
 "suggested_zone": {"id": "z01", "name": "Kashmere Gate ISBT"}, "suggested_lat": 28.6677, "suggested_lon": 77.2280,
 "source": "gemini"}
```

---

## 12. AWS infrastructure

### 12.1 `backend/template.yaml`
```yaml
AWSTemplateFormatVersion: '2010-09-09'
Transform: AWS::Serverless-2016-10-31
Description: WarmConnect - winter relief network backend

Parameters:
  GeminiApiKey: { Type: String, NoEcho: true }
  GeminiModel:  { Type: String, Default: gemini-2.5-flash }
  CoordinatorKey: { Type: String, NoEcho: true, Default: winter-demo }
  AllowedOrigin: { Type: String, Default: "*" }

Globals:
  Function:
    Runtime: python3.12
    Architectures: [x86_64]
    MemorySize: 1024
    Timeout: 29
    CodeUri: src/
    Environment:
      Variables:
        APP_ENV: aws
        TABLE_NAME: !Ref AppTable
        BUCKET_NAME: !Ref ProofBucket
        ALERTS_TOPIC_ARN: !Ref AlertsTopic
        GEMINI_API_KEY: !Ref GeminiApiKey
        GEMINI_MODEL: !Ref GeminiModel
        COORDINATOR_KEY: !Ref CoordinatorKey
        ALLOWED_ORIGIN: !Ref AllowedOrigin

Resources:
  AppTable:
    Type: AWS::DynamoDB::Table
    Properties:
      BillingMode: PAY_PER_REQUEST
      AttributeDefinitions:
        - { AttributeName: pk, AttributeType: S }
        - { AttributeName: sk, AttributeType: S }
      KeySchema:
        - { AttributeName: pk, KeyType: HASH }
        - { AttributeName: sk, KeyType: RANGE }
      TimeToLiveSpecification: { AttributeName: ttl, Enabled: true }

  ProofBucket:
    Type: AWS::S3::Bucket
    Properties:
      PublicAccessBlockConfiguration:
        BlockPublicAcls: true
        BlockPublicPolicy: true
        IgnorePublicAcls: true
        RestrictPublicBuckets: true
      CorsConfiguration:
        CorsRules:
          - AllowedMethods: [PUT, GET]
            AllowedOrigins: [!Ref AllowedOrigin]
            AllowedHeaders: ["*"]
            MaxAge: 3000
      LifecycleConfiguration:
        Rules:
          - { Id: expire-proofs, Status: Enabled, ExpirationInDays: 30 }

  AlertsTopic:
    Type: AWS::SNS::Topic
    Properties: { DisplayName: WarmConnect }

  HttpApi:
    Type: AWS::Serverless::HttpApi
    Properties:
      CorsConfiguration:
        AllowOrigins: [!Ref AllowedOrigin]
        AllowMethods: [GET, POST, PATCH, DELETE, OPTIONS]
        AllowHeaders: [content-type, x-coordinator-key]
        MaxAge: 600

  ApiFunction:
    Type: AWS::Serverless::Function
    Properties:
      Handler: app.lambda_handlers.api_handler
      Policies:
        - DynamoDBCrudPolicy: { TableName: !Ref AppTable }
        - S3CrudPolicy: { BucketName: !Ref ProofBucket }
        - Statement:
            - Effect: Allow
              Action: [sns:Publish, sns:Subscribe, sns:Unsubscribe]
              Resource: "*"
      Events:
        Proxy:
          Type: HttpApi
          Properties: { ApiId: !Ref HttpApi, Path: /{proxy+}, Method: ANY }

  NightWatchFunction:
    Type: AWS::Serverless::Function
    Properties:
      Handler: app.lambda_handlers.nightwatch_handler
      Timeout: 300
      Policies:
        - DynamoDBCrudPolicy: { TableName: !Ref AppTable }
        - Statement:
            - Effect: Allow
              Action: [sns:Publish]
              Resource: !Ref AlertsTopic
      Events:
        Evening:
          Type: ScheduleV2
          Properties:
            ScheduleExpression: cron(0 18 * * ? *)
            ScheduleExpressionTimezone: Asia/Kolkata

Outputs:
  ApiUrl: { Value: !Sub "https://${HttpApi}.execute-api.${AWS::Region}.amazonaws.com" }
  TableName: { Value: !Ref AppTable }
  BucketName: { Value: !Ref ProofBucket }
  TopicArn: { Value: !Ref AlertsTopic }
```
Region `ap-south-1`.

### 12.2 Handlers
```python
from mangum import Mangum
from app.main import app
api_handler = Mangum(app, lifespan="off")

def nightwatch_handler(event, context):
    # asyncio.run(run_nightwatch(get_store(), notify=True)); log summary; return it
```
On first API call in AWS, if `ZONE` partition is empty, auto-load the seed (guarded by a `META#seeded` item) so a fresh deploy is never blank.

### 12.3 SNS
- Volunteer sign-up with email → `subscribe(Protocol="email", Endpoint=email, Attributes={"FilterPolicy": json.dumps({"audience": ["volunteer", f"volunteer:{vid}"]})}, ReturnSubscriptionArn=True)`. Coordinator email (env `COORDINATOR_EMAIL`, optional) subscribes with `{"audience": ["coordinator"]}`. Tell users to confirm the AWS email.
- Publish with `MessageAttributes={"audience": {"DataType": "String", "StringValue": "volunteer:abc"}}` for a personal mission, `"volunteer"` for broadcast, `"coordinator"` for the brief.
- `OutboxNotifier` locally.

### 12.4 S3 uploads
`storage.py`: `presign_put(content_type) -> {url, key}` with `generate_presigned_url("put_object", Params={Bucket, Key: f"proofs/{date}/{uuid}.{ext}", ContentType}, ExpiresIn=300)`; `presign_get(key)` for display (300 s). Locally: `POST /api/uploads/local` saves to `backend/.uploads/` and serves via a static route.

### 12.5 Amplify
Same `amplify.yml` as a Vite monorepo app:
```yaml
version: 1
applications:
  - appRoot: frontend
    frontend:
      phases:
        preBuild: { commands: [npm ci] }
        build: { commands: [npm run build] }
      artifacts: { baseDirectory: dist, files: ['**/*'] }
      cache: { paths: [node_modules/**/*] }
```
Amplify console: monorepo root `frontend`, env `VITE_API_URL`, SPA rewrite rule `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>` → `/index.html` (200).

---

## 13. Configuration, local dev, human steps

### 13.1 `backend/.env.example`
```
APP_ENV=local
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
COORDINATOR_KEY=winter-demo
COORDINATOR_EMAIL=
TABLE_NAME=
BUCKET_NAME=
ALERTS_TOPIC_ARN=
ALLOWED_ORIGIN=http://localhost:5173
```

### 13.2 Run locally
```bash
cd backend && python3.12 -m venv .venv && source .venv/bin/activate && pip install -r requirements-dev.txt
cd backend && uvicorn app.main:app --reload --app-dir src --port 8000
cd backend && pytest -q && ruff check src tests
cd frontend && npm install && npm run dev
```
Local startup auto-seeds the memory store.

### 13.3 Human-only steps (Claude Code: ask, then continue)
1. Gemini API key from Google AI Studio → `backend/.env`.
2. AWS CLI + SAM CLI configured (`aws configure`, region `ap-south-1`).
3. `sam build && sam deploy --guided` in `backend/`.
4. Public GitHub repo + Amplify Hosting connection.
5. Confirm SNS subscription emails for the test volunteer/coordinator addresses.
6. Record the video, submit the form.

---

## 14. Frontend

### 14.1 Design system
- **Look:** warm and humane, unlike typical dark dashboards. Background warm off-white `#fbf7f2`, cards white with soft shadow, primary **ember orange** `#ea580c`, secondary deep navy `#1e293b`, success green `#16a34a`. WVI scale: watch `#3b82f6`, elevated `#f59e0b`, high `#f97316`, critical `#dc2626`. Optional dark mode for the coordinator "night ops" page.
- **Fonts:** "Inter" UI, "Fraunces" or "DM Serif Display" for big headlines (human, editorial feel).
- **Accessibility:** WCAG AA; large tap targets (≥ 44 px) on Reporter and Volunteer pages (used at night on phones, maybe with gloves); text + icon for every status; screen-reader labels; Hindi font fallback (`"Noto Sans Devanagari"`).
- **Mobile-first** for Reporter, Donor, Volunteer pages; desktop-first for Coordinator.
- Persistent **DemoBanner**: "Demo city: Delhi · illustrative data · Reset demo".

### 14.2 Privacy and dignity rules (enforce in UI and API)
- No beneficiary names, faces, or phone numbers. Reporter contact optional; stored masked (`98xxxxxx21`) and shown only to coordinators.
- Photo upload screen: "Photograph only the items or the handover place. Never people's faces." 
- Public pages (Impact, Pledge ledger) show zone names and times only, never exact pins of people.
- Donor/volunteer emails are never returned by list endpoints.

### 14.3 Global UI
- NavBar: logo (flame-in-a-heart SVG) "WarmConnect", role switcher (Reporter · Donor · Volunteer · Coordinator) that navigates to the role's page, language toggle EN/हिं (P1 strings for Reporter/Volunteer).
- `useIdentity`: chosen volunteer id/name stored in `localStorage` ("You are: Priya (bike)").
- Footer: attributions (OpenStreetMap contributors, CARTO, Open-Meteo CC BY 4.0), "Built on AWS".

### 14.4 Pages

**HomePage (`/`)**
- Headline: "Tonight in Delhi: feels like 4 °C. 312 people still need help."
- City map with zone circles sized by `unsheltered_est`, colored by WVI; needs as small pins; hubs as house icons.
- KPI tiles: open needs, people waiting, blankets at hubs, volunteers available, delivered tonight.
- Four role cards with one-line descriptions and CTAs.

**ReportPage (`/report`)** — the "wow" intake
1. Big textarea + **VoiceButton** (Web Speech API `webkitSpeechRecognition`, `lang` hi-IN or en-IN; hide the button if unsupported). Example chips that fill the textarea: Hindi, Hinglish, English samples.
2. "Understand with AI" → `ParsePreview`: people / children / elderly counters, item chips with quantity editors, urgency badge + reason, safety flags (critical medical → red banner "Call 112 now"), missing-info hints, language detected, source badge.
3. `PinPicker` map centered on the suggested zone; drag pin to exact spot; shows zone name.
4. Duplicate check → dialog: "Possibly already reported 200 m away, 3 h ago — add to it / submit anyway".
5. Submit → success screen with request id and "What happens next" (coordinator allocates → volunteer delivers).

**DonatePage (`/donate`) and PledgePage (`/pledge/:id`)**
- Pledge form: display name (public, can be "Anonymous"), optional email (for delivery updates), item quantities, hub picker (map + list with distance from browser location if granted, hours, address).
- Shows "What's needed most tonight" (open demand minus stock per item) so donors give the right things.
- PledgePage: status stepper (Pledged → Received at hub → Out for delivery → Delivered), `LedgerTimeline` with each event, totals ring (delivered / in transit / at hub), "zones reached" chips, share link.

**VolunteerPage (`/volunteer`) and MissionPage (`/mission/:id`)**
- Sign-up form (name, optional email, home pin, vehicle, availability, languages) or "I'm already registered" picker.
- My missions list (status chips).
- MissionPage: summary (hub pickup, stops, km, minutes), pickup checklist with exact counts, map with numbered stops and route polyline, ordered `StopRow`s each with "Navigate" (opens `https://www.google.com/maps/dir/?api=1&destination={lat},{lon}`), "Delivered" (dialog with quantity steppers defaulting to allocated, note, optional photo) and "Couldn't deliver" (reason). AI mission brief card (P1) with language toggle. "Complete mission" returns leftovers.

**CoordinatorPage (`/coordinate`)** — the operations centre
- Left: map with layers (zones/WVI, needs, hubs, mission routes in distinct colors), layer toggles.
- Right column tabs:
  - **Tonight:** Night Brief card (headline, situation, priority zones, stock warnings, volunteer plan, safety), "Run Night Watch now".
  - **Needs:** sorted by priority, filters, inline edit urgency/cancel, duplicate flags.
  - **Allocate:** "Preview allocation" (dry run) → `AllocationPreview` (missions with volunteer, stops, load, km; unmet with reasons; summary incl. critical-zone coverage) → "Dispatch missions" (commit). Mission routes appear on the map.
  - **Hubs & pledges:** stock table per hub, incoming pledges with "Mark received".
  - **Zones:** WVI table with components bars and drivers.
- Coordinator key prompt (prefilled `winter-demo` in demo mode), stored in `sessionStorage`.

**ImpactPage (`/impact`)**
- Counters: people reached, items delivered by type, missions completed, km driven by volunteers, critical-zone coverage %.
- Live feed of anonymized delivery events.
- Chart: deliveries by hour tonight (Recharts).

**HowItWorksPage (`/how-it-works`)**
- WVI formula, priority formula, allocation steps, ledger diagram, AI usage and guardrails, privacy rules, AWS architecture, limitations (illustrative data, haversine distances).

### 14.5 API client and states
Typed `lib/api.ts`; TanStack Query with `refetchInterval` 15 s on Coordinator and Mission pages (live feel without websockets); optimistic UI for "Delivered"; skeletons, error states with retry, and empty states everywhere.

---

## 15. Build phases (commit after each)

**Phase 1 — Skeleton (≈1 h).** git init, `.gitignore`, FastAPI health, config, store (memory + dynamo), catalog, Vite React TS + Tailwind + router + AppShell + role switcher + placeholder pages. ✅ health visible in footer.

**Phase 2 — Seed + WVI (≈2.5 h).** seed JSON + loader + auto-seed, Open-Meteo tonight's cold with cache/fallback, WVI, priority, `/api/zones`, `/api/hubs`, `/api/needs` list, `/api/catalog`. Tests for WVI and priority. ✅ zones return live WVI.

**Phase 3 — Intake (≈2.5 h).** Gemini wrapper (timeout, cache, validation), extraction schema + prompts, keyword fallback parser (EN/HI), zone matching, dedupe, `/api/needs/parse`, `/api/needs`, check-duplicate, merge. Tests incl. fallback on 6 sample texts (Hindi, Hinglish, English). ✅ parse works with and without key.

**Phase 4 — Pledges, lots, ledger (≈2 h).** pledges, receive → lots, ledger events, `/api/pledges/{id}`. Tests (FIFO). ✅ ledger shows pledged/received.

**Phase 5 — Allocation + missions (≈3 h).** allocation engine, routing (NN + 2-opt), dry run/commit, missions endpoints, deliveries, complete/return, feed, impact. Tests (§9.5). ✅ end-to-end in tests: pledge → receive → allocate → deliver → ledger says "delivered".

**Phase 6 — Frontend (≈5 h).** design system, Home, Report (voice + parse preview + pin + dedupe), Donate + Pledge ledger, Volunteer + Mission, Coordinator (tabs + map layers), Impact. Mobile checks at 375 px. ✅ full story clickable locally.

**Phase 7 — Night Watch + notifications + AI briefs (≈2 h).** nightwatch engine, NightBrief + MissionBrief with fallbacks, notifier (SNS/outbox), uploads (S3/local), `/api/demo/reset`. ✅ outbox shows brief and mission emails.

**Phase 8 — AWS deploy (≈2 h with human).** `template.yaml`, `amplify.yml`, README. Human deploys; Claude Code helps debug. ✅ live URL; scheduled Night Watch visible in EventBridge; test emails received; photo upload works through S3.

**Phase 9 — Polish (rest).** HowItWorks page, Hindi strings, empty/error states, copy, favicon/OG image, Lighthouse, `docs/writeup.md`.

**Timeline (IST):** Dec 17 → Phases 1–4 · Dec 18 → Phases 5–6 · Dec 19 → Phases 7–9 · Dec 20 → video + writeup, submit by **6 PM IST**. Check the YouTube link in a signed-out browser.

---

## 16. Quality bar

- `pytest -q` green (engines + API tests with respx-mocked Open-Meteo and a fake Gemini client); `ruff` clean; `npm run build` zero errors.
- Invariants checked in tests: no negative stock; delivered ≤ allocated; ledger totals per pledge equal pledged quantities (delivered + in transit + at hub).
- Resilience: remove the Gemini key → intake, brief and mission brief still work (rules badge). Block Open-Meteo → cached/default temperatures with notice.
- Performance: parse < 8 s; allocation for 50 needs / 15 volunteers < 1 s; page loads < 2 s warm.
- Security: input validation everywhere, coordinator key on privileged writes, private S3 with short presigned URLs, CORS restricted in prod, no secrets in the frontend, emails never exposed in lists.

---

## 17. Demo video script (≤ 3:00, must show AWS)

| Time | Shot | Voice-over |
|---|---|---|
| 0:00–0:15 | Text slides: cold nights, people sleeping outside, scattered donations | "Every winter, help exists, but it doesn't reach the right place on the coldest night." |
| 0:15–0:35 | HomePage cold map, WVI | "WarmConnect scores every zone with a Winter Vulnerability Index from tonight's forecast and local exposure." |
| 0:35–1:05 | ReportPage: speak Hindi into the mic → parsed need, pin, duplicate warning | "Anyone can report in their own language. Gemini turns a voice note into a verified request." |
| 1:05–1:20 | DonatePage: pledge 20 blankets, "most needed tonight" | "Donors see what's needed tonight." |
| 1:20–1:50 | Coordinator: Night Brief, Preview allocation → Dispatch; routes appear | "One click allocates stock by priority, packs it into volunteer vehicles, and plans the shortest route." |
| 1:50–2:15 | Phone view: volunteer mission, navigate, mark delivered with item photo | "Volunteers get a step-by-step mission." |
| 2:15–2:30 | PledgePage ledger updates: "14 delivered at Kashmere Gate 23:42" | "And donors see exactly where their blankets went." |
| 2:30–2:50 | AWS console: Lambda, EventBridge 18:00 Asia/Kolkata, DynamoDB items, S3 proof, SNS email | "Night Watch runs on AWS every evening…" |
| 2:50–3:00 | Architecture slide | "WarmConnect: no one left out in the cold." |

Use `/api/demo/reset` before each take.

---

## 18. Writeup template (`docs/writeup.md`)

1. Problem · 2. What we built · 3. How it works (WVI, intake, allocation, ledger, Night Watch) · 4. Where AWS fits (table + diagram) · 5. Impact and who uses it this season · 6. Responsible AI & privacy · 7. What's next (real DUSIB/NGO data, WhatsApp intake via Amazon End User Messaging, multi-city) · 8. **AI tools used: Claude Code (coding assistant), Google Gemini API (in-product AI)** — required by rules · 9. Credits & licences (Open-Meteo CC BY 4.0, OpenStreetMap, CARTO, libraries).

---

## 19. Known pitfalls

- Open-Meteo: one location → object, many → array. Normalize.
- DynamoDB floats → store JSON strings in `data`.
- Leaflet uses `[lat, lng]`; keep all coordinates as `{lat, lon}` objects in the API.
- Web Speech API works in Chrome/Edge only; hide the mic elsewhere. It needs HTTPS (Amplify gives it) or localhost.
- API Gateway ~30 s limit → Gemini timeout 20 s; never chain two Gemini calls in one request.
- Gemini schema restrictions (§10.1); always validate and fall back.
- Gemini free-tier rate limits → cache, and generate briefs on demand (button), not on page load.
- SNS email subscriptions need confirmation before messages arrive.
- S3 presigned PUT must send the same `Content-Type` the URL was signed with; bucket CORS must allow the Amplify origin.
- Vite env vars must start with `VITE_` and are set at build time in Amplify.
- `sam build` packages `src/` only; if `pydantic_core` fails to import on Lambda, use `sam build --use-container`.
- Leaflet CSS import and Vite marker-icon fix are required.
- All times shown in IST (`Asia/Kolkata`).
