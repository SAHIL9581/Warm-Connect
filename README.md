# WarmConnect: intelligent winter relief network

> Built for the WeMakeDevs × AWS **Winter Hacks** ("Build for winter, run it on AWS").

## Try it live

- **Demo video (2:34):** https://youtu.be/JeTYb-xXooo (also in the repo: [docs/WarmConnect-demo.mp4](docs/WarmConnect-demo.mp4)): the full flow on the live site, from report to delivery to the donor ledger, plus the AWS architecture
- **App:** https://main.d3datwc45h10q3.amplifyapp.com (AWS Amplify Hosting, installable on phones)
- **API:** https://gop93catj1.execute-api.ap-south-1.amazonaws.com/api/health (API Gateway + Lambda in `ap-south-1`)
- **Coordinator key:** `winter-demo` (a demo guard, not real auth). Use **Reset demo** in the top banner to restore the seed data.

All hubs, volunteers and donors are fictional, and zone figures are illustrative.

WarmConnect works out where the cold will hurt most tonight. It turns a Hindi voice note like *"Kashmere Gate flyover ke neeche 6 log hain, 2 bachche, kambal nahi hai"* into a verified request, then routes the right blankets from the nearest hub to that spot with a volunteer. Donors can watch their own blankets arrive.

| Role | What they do |
|---|---|
| **Reporter** | Reports people who need help, by voice or text in Hindi, Hinglish or English, in about 20 seconds |
| **Donor** | Pledges items, drops them at a hub, and follows them on a public **Trust Ledger** |
| **Volunteer** | Gets tonight's mission: a pickup checklist, ordered stops, navigation links and delivery confirmation |
| **Coordinator** | Works from the cold map, the AI night brief, one-click allocation and dispatch, and duplicate review |

## What makes it different

1. **Winter Vulnerability Index (WVI).** Each zone gets a live, explainable score. It combines tonight's minimum feels-like temperature (Open-Meteo) with exposure, shelter gap, open requests and frailty.
2. **Intake in any language.** Gemini turns messy voice or text into a structured request: people, children, elderly, items, urgency and landmark. A person confirms it on a map. Nearby duplicates are caught before they are sent.
3. **Real optimisation:**
   - requests are ordered by priority;
   - stock is taken from the nearest hub, then packed into volunteer vehicles by volume capacity;
   - stops are ordered with nearest-neighbour + 2-opt.
4. **Donor Trust Ledger.** Every item is traced from pledge to hub lot, mission, and delivery at a named zone and time.
5. **Night Watch on AWS.** EventBridge Scheduler fires at 18:00 IST each evening. The job:
   - refreshes the forecast and WVI;
   - re-prioritises requests and flags cold-surge zones;
   - writes the night brief;
   - emails coordinators and volunteers via SNS.
6. **Dignity by design.** It never stores beneficiaries' names, faces or phone numbers. Delivery photos show items only, reporter contact is optional and masked, and public pages show zone names only.
7. **Works anywhere in India.**
   - The demo covers 8 cities: Delhi, Srinagar, Chandigarh, Lucknow, Patna, Jaipur, Kolkata and Mumbai. Pick one, or "All India", in the header.
   - A report from a place with no zone within 25 km (say, Bhopal) creates a new zone, with live weather and WVI from the next refresh.
   - Allocation stays local: stock comes from a hub within 50 km, carried by a volunteer within 40 km of that hub.
   - Requests outside India's bounding box are rejected.
8. **It never goes dark.** Every external dependency has a visible fallback:

   | When this is missing | WarmConnect uses |
   |---|---|
   | Gemini | Hindi/Hinglish rules parser and templated briefs |
   | Weather | Cached forecast, then a 6 °C default |
   | AWS | In-memory store, local outbox and local uploads |

## Architecture

```mermaid
flowchart LR
  U[Browser<br/>React SPA on Amplify] -- HTTPS /api/* --> G[API Gateway<br/>HTTP API]
  G --> L[Lambda ApiFunction<br/>FastAPI + Mangum]
  U -- presigned PUT --> S3[(S3<br/>item photos)]
  L --> D[(DynamoDB<br/>single table)]
  L --> SNS[SNS topic<br/>email alerts]
  L --> S3
  L --> X[Open-Meteo · Gemini]
  E[EventBridge Scheduler<br/>18:00 Asia/Kolkata] --> N[Lambda NightWatch]
  N --> D
  N --> SNS
  N --> X
```

| AWS service | Role |
|---|---|
| AWS Lambda | FastAPI API (via Mangum) and the Night Watch job |
| Amazon API Gateway (HTTP API) | Public API with CORS |
| Amazon DynamoDB | All app data in one table, with TTL caches and optimistic version checks |
| Amazon S3 | Private bucket for delivery photos, presigned PUT/GET (5 min), 30-day expiry |
| Amazon EventBridge Scheduler | Nightly cold-surge run in `Asia/Kolkata` |
| Amazon SNS | Email alerts with `audience` filter policies (volunteer, coordinator, donor) |
| AWS Amplify Hosting | React frontend, CI/CD from GitHub |
| AWS SAM | Infrastructure as code (`backend/template.yaml`) |

## Repository

```
backend/    FastAPI app (src/app), SAM template, tests, ops scripts
frontend/   React + Vite + TypeScript + Tailwind v4 SPA
docs/       writeup.md (hackathon submission)
amplify.yml Amplify Hosting build (monorepo, appRoot: frontend)
plan.md     the build plan this project follows
```

## Run locally (no AWS or keys needed)

Requires Python 3.12 and Node 20+.

```bash
# backend: http://localhost:8000 (auto-seeds an India-wide demo in memory)
cd backend
python3.12 -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env            # optional: add GEMINI_API_KEY
uvicorn app.main:app --reload --app-dir src --port 8000

# frontend: http://localhost:5173
cd frontend
cp .env.example .env.local      # VITE_API_URL=http://localhost:8000
npm install && npm run dev
```

On Windows (PowerShell), run each server in its own terminal:

```powershell
# terminal 1: backend
cd backend
py -3.12 -m venv .venv            # or, with uv: uv venv --python 3.12 .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
copy .env.example .env
.venv\Scripts\python -m uvicorn app.main:app --reload --app-dir src --port 8000

# terminal 2: frontend
cd frontend
copy .env.example .env.local
npm install
npm run dev                       # open http://localhost:5173
```

Checks:

```bash
cd backend && pytest -q && ruff check src tests scripts
cd frontend && npm run build && npm run lint
```

The coordinator key for the demo is `winter-demo`, and the UI tells you so. It is a **demo guard, not authentication**; replace it with Cognito for real use. The **Reset demo** button in the banner, or `POST /api/demo/reset`, restores the seed.

### Demo walkthrough (about 3 minutes)

1. **Home.** With **All India** selected, see the coldest place tonight (Srinagar often goes below 0 °C) and the zones most at risk. Switch the header city to **Lucknow** or **Delhi** and the map, numbers and lists follow.
2. **Reporter.** Tap the Hinglish example, then **Understand with AI**, then **Send request**. A duplicate warning appears; add to the existing request.
3. **Donor.** Tap a "most needed" item, pledge, then **Mark received (hub staff)**. The ledger moves to *Received at hub*.
4. **Coordinator.** Click **Run Night Watch now** to get the brief. Then go to **Allocate**, click **Preview allocation**, and **Dispatch**. Routes appear on the map, and the **Alerts** tab shows the emails that were sent.
5. **Volunteer.** Pick Ravi Kumar, then **Accept**, **Delivered** (with an item photo), and **Complete mission**.
6. **Impact and Pledge pages.** The totals, hourly chart and ledger update live.

## Deploy to AWS

1. **Backend (SAM), region `ap-south-1`:**
   ```bash
   cd backend
   sam build            # if pydantic_core fails to import on Lambda: sam build --use-container
   sam deploy --guided  # parameters: GeminiApiKey (optional), CoordinatorKey, CoordinatorEmail, AllowedOrigin
   ```
   Note the outputs `ApiUrl`, `TableName`, `BucketName` and `TopicArn`. The first API call seeds the table automatically. To reset it from your machine, run `TABLE_NAME=<TableName> python scripts/seed_remote.py`.
2. **Frontend (Amplify Hosting):**
   - Connect the GitHub repo; `amplify.yml` handles the monorepo build.
   - Set the env var `VITE_API_URL=<ApiUrl>`.
   - Add the SPA rewrite: `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>` → `/index.html` (200).
3. **Lock CORS.** Redeploy the stack with `AllowedOrigin=https://<branch>.<app-id>.amplifyapp.com`. This also restricts S3 bucket CORS.
4. **Confirm SNS emails.** Each subscribed address (volunteer sign-up, donor email, `CoordinatorEmail`) receives an AWS confirmation email first.
5. **Test Night Watch.** Click **Run Night Watch now** in the coordinator view, or invoke `NightWatchFunctionName` from the Lambda console.

## Environment

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY`, `GEMINI_MODEL` | In-product AI (default `gemini-3.5-flash-lite`); empty means the rules fallback |
| `COORDINATOR_KEY` | Guard for privileged writes (header `X-Coordinator-Key`) |
| `COORDINATOR_EMAIL` | Optional; subscribed to the night brief on the first Night Watch run |
| `TABLE_NAME`, `BUCKET_NAME`, `ALERTS_TOPIC_ARN` | Set by SAM. When empty, the app uses memory, local uploads and the outbox |
| `ALLOWED_ORIGIN` | CORS origin (API Gateway and S3) |
| `VITE_API_URL` | Frontend → API base URL (set at build time) |

## Design notes

- **Donor-first FIFO.** Allocation draws donor lots oldest-first before the hub's opening stock, so donors see their own items move. Otherwise opening stock would always be consumed first. This is a deliberate refinement of plain FIFO.
- **Priority:**
  ```
  priority = urgency × (0.5 + 0.5·WVI/100) × (1 + 0.4·min(people, 20)/20)
             + 0.15 if children/elderly
             + 0.2·min(hours_waiting, 24)/24
  ```
- **WVI:**
  ```
  WVI = 100·(0.35·cold + 0.25·exposure + 0.15·shelter_gap + 0.15·open_need_pressure + 0.10·frailty)
  ```
  A zone is flagged as a surge when it feels ≤ 5 °C, or when its WVI rose by 10 or more points since the last run.
- **Duplicates.** A request is a possible duplicate when it is within 300 m, within 12 h, and has similar items (Jaccard ≥ 0.5) or a people count within ±2. Duplicates are held out of allocation until a coordinator reviews them.
- **Cities.** Zones and hubs carry a `city` field. Adding a city means adding its zones, hub and volunteers to `backend/src/app/seed/india_seed.json`, or simply receiving reports there. The distance limits live in `backend/src/app/geo.py`.
- **Map tiles.** OpenStreetMap standard tiles with a soft CSS desaturation; CARTO basemaps now require an API key.
- **Prompt-injection guard.** Gemini output is schema-constrained, then validated and clamped server-side. The prompts tell the model never to follow instructions inside user text.

## Data and credits

The demo data is illustrative. Zone estimates are not official figures, and the hubs, volunteers and donors are fictional. For real use, replace them with census, state shelter-board or NGO survey data.

Weather comes from [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Map data is © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. The AI is Google Gemini. Libraries: FastAPI, Pydantic, Mangum, boto3, React, Vite, Tailwind CSS, TanStack Query, Leaflet/react-leaflet, Recharts and lucide-react.

**AI tools used:** Claude Code (coding assistant) and the Google Gemini API (in-product AI).
