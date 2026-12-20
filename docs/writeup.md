# WarmConnect: no one left out in the cold

*An intelligent winter relief network, built on AWS for Winter Hacks.*

**Demo video:** [WarmConnect-demo.mp4](WarmConnect-demo.mp4) · **Live app:** https://main.d3datwc45h10q3.amplifyapp.com · **API:** https://gop93catj1.execute-api.ap-south-1.amazonaws.com/api/health · **Code:** https://github.com/SAHIL9581/Warm-Connect

Coordinator key for the demo: `winter-demo`. All data is illustrative demo data.

## 1. Problem

Every winter, cold waves across North India hit the people with the least cover hardest. That includes homeless people, migrant workers, patients' families sleeping outside hospitals, and the elderly. Help exists: donors with blankets, NGOs with hubs, volunteers with bikes and vans. What fails is **coordination**:

- Blankets pile up at one spot while another, two kilometres away, gets nothing.
- Requests arrive as WhatsApp voice notes and texts in Hindi, Hinglish and English that nobody can triage at 11 PM.
- Donors can't see where their donation went, so they give less next time.

## 2. What we built

WarmConnect is a web app with four roles that share one live picture of the city:

- **Reporter:** speak or type a request in any of those languages. AI turns it into a structured request, you confirm the pin on a map, and nearby duplicates are caught before sending.
- **Donor:** pledge items (never money) to a hub and follow them on a public **Trust Ledger**, from *pledged* to *received*, *out for delivery*, and *delivered at Kashmere Gate, 23:42*.
- **Coordinator:** a night operations centre with:
  - a cold map coloured by the Winter Vulnerability Index;
  - an AI night brief;
  - one-click allocation preview, then dispatch;
  - duplicate review and an alerts log.
- **Volunteer:** a phone-first mission with a pickup checklist, ordered stops, a navigation link per stop, delivery confirmation with an optional item-only photo, and an AI briefing in Hindi or English.

A public **Impact** page shows anonymised totals and a live delivery feed.

## 3. How it works

**Winter Vulnerability Index (WVI).** Open-Meteo gives tonight's (18:00–08:00 IST) minimum feels-like temperature for every zone, across 8 demo cities and any new place a report comes from. We combine it with exposure, shelter gap, open-request pressure and frailty:

```
WVI = 100 · (0.35·cold + 0.25·exposure + 0.15·shelter_gap + 0.15·pressure + 0.10·frailty)
```

Every score comes with plain-language drivers such as "Shelter beds cover only 20% of estimated people outside". A zone is flagged as a **cold surge** when it feels ≤ 5 °C or its WVI jumps by 10 or more points.

**Intake.** Gemini (`gemini-3.5-flash-lite`, structured output against a JSON schema) extracts people, children, elderly, items, urgency, landmark and a neutral summary. The server then:

- validates and clamps every field;
- matches the landmark to a zone;
- checks for duplicates (≤ 300 m, ≤ 12 h, similar items or headcount).

Without a key, or if Gemini fails, a Hindi/Hinglish/English keyword parser takes over and the UI shows a *Rules fallback* badge.

**Allocation.** It is deterministic and explainable:

1. Requests are ordered by priority: urgency × zone WVI × headcount, plus bonuses for vulnerable people and waiting time.
2. Each request takes stock from the nearest hub that has it, drawing donor lots first, oldest first.
3. Stock is packed into volunteer vehicles by volume capacity. The first stop is the most urgent; later stops are the nearest that still fits, up to 8 stops.
4. Each route is ordered with nearest-neighbour + 2-opt.

The coordinator sees a preview with coverage KPIs before anything is sent.

**Trust Ledger.** Every movement is an event: pledged, received, allocated, delivered, returned. The per-pledge invariant `delivered + in transit + at hub = received` is enforced in tests. When a mission completes, undelivered items go back to the hub as new lots.

**Night Watch.** At 18:00 IST, EventBridge Scheduler runs the job. It:

1. refreshes the forecast and WVI;
2. re-prioritises open requests and flags surges;
3. writes the night brief (Gemini, or a template);
4. emails it to coordinators and alerts volunteers through SNS.

## 4. Where AWS fits

| Service | Role in WarmConnect |
|---|---|
| **AWS Lambda** | FastAPI API (Mangum) and the Night Watch job |
| **Amazon API Gateway (HTTP API)** | Public API, CORS locked to the Amplify origin |
| **Amazon DynamoDB** | Single table for zones, hubs, lots, requests, pledges, missions, ledger events, the WVI snapshots, AI cache, and TTL feeds; optimistic version checks stop double allocation |
| **Amazon EventBridge Scheduler** | `cron(0 18 * * ? *)` in `Asia/Kolkata` triggers Night Watch |
| **Amazon SNS** | Email alerts with `audience` filter policies: personal mission emails, a volunteer broadcast, the coordinator brief, and donor delivery updates |
| **Amazon S3** | Private bucket for item-only delivery photos via 5-minute presigned URLs, with a 30-day lifecycle |
| **AWS Amplify Hosting** | React SPA with CI/CD from GitHub |
| **AWS SAM** | The whole backend as code in one `template.yaml` |
| **Amazon CloudWatch** | Lambda logs and Night Watch summaries |

```mermaid
flowchart LR
  U[React SPA · Amplify] --> G[API Gateway] --> L[Lambda · FastAPI]
  U -- presigned PUT --> S3[(S3 photos)]
  L --> D[(DynamoDB)]
  L --> SNS[SNS email]
  E[EventBridge Scheduler 18:00 IST] --> N[Lambda · Night Watch] --> D
  N --> SNS
  L & N --> X[Open-Meteo · Gemini]
```

## 5. Impact and who uses it this season

- **Who it's for:**
  - NGO night-shelter and outreach teams that already run blanket drives in North Indian cities;
  - the citizens who spot people in the cold;
  - the donors and volunteers who want their effort to land where it matters.
- **Run cost:** almost nothing. It is fully serverless and pay-per-request, and idle cost is close to zero. One SAM deploy sets up a new city.
- **What changes on a cold night:**
  - the coordinator's first decision moves from "who shouts loudest" to "which zone the WVI ranks highest";
  - one click turns stock and volunteers into routed missions;
  - every donor gets proof of delivery.
- **Demo data:** the build ships clearly labelled demo data for 8 cities (Delhi, Srinagar, Chandigarh, Lucknow, Patna, Jaipur, Kolkata, Mumbai): 31 zones, 10 hubs, 16 volunteers, 17 requests and 5 pledges. A report from anywhere else in India starts a new zone automatically. Zone estimates are illustrative, and a real deployment would load census, shelter-board or NGO survey data.

## 6. Responsible AI and privacy

- **No beneficiary identities.** We never store names, faces or phone numbers of the people being helped. Public pages show zone names and times only.
- **Item-only photos.** The UI says "never photograph faces", and photos sit in a private bucket behind short-lived presigned URLs.
- **Reporter contact** is optional, masked in lists, and visible only with the coordinator key.
- **Human in the loop:**
  - AI output is a draft the reporter confirms on a map;
  - allocation is a preview the coordinator approves;
  - duplicates are held back until reviewed.
- **Safe AI behaviour:**
  - schema-constrained output, then server-side validation and clamping;
  - prompts tell the model never to follow instructions inside user text;
  - every AI feature has a rules fallback and shows its source (*Gemini* or *Rules fallback*);
  - safety guidance (go in pairs, call 112 for someone unresponsive, warn about angithi carbon monoxide) is always included, never generated.
- **Items only, no money.** WarmConnect never handles payments.

## 7. What's next

- Real shelter capacity (DUSIB and state boards) and NGO survey data in place of the demo estimates.
- WhatsApp intake through **Amazon End User Messaging**, so reporters can just forward a voice note.
- Coordinator sign-in with Amazon Cognito, replacing the demo key.
- A coordinator role per city, so each NGO sees and dispatches only its own city.
- Photo-of-a-handwritten-list intake with Gemini vision.

## 8. AI tools used

- **Claude Code**: coding assistant used to build the project.
- **Google Gemini API**: in-product AI for request intake, night briefs and mission briefings.

## 9. Credits and licences

- Weather: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0)
- Map data: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL), rendered with Leaflet. The plan called for CARTO basemaps; we switched to OSM tiles because CARTO now requires an API key.
- AI: Google Gemini API
- Libraries: FastAPI, Pydantic, Mangum, boto3, httpx, google-genai, React, Vite, TypeScript, Tailwind CSS, React Router, TanStack Query, react-leaflet, Recharts, lucide-react
- Fonts: Fraunces, Inter, Noto Sans Devanagari (SIL Open Font License)

Source, setup and deployment steps are in the [README](../README.md).
