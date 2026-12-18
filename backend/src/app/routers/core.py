"""Health, catalog, zones, hubs, impact, Night Watch, uploads, outbox, demo reset."""

from collections import defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Request
from fastapi.responses import FileResponse

from app import repo
from app.ai import gemini
from app.catalog import ITEMS, VEHICLES
from app.clients import storage
from app.clients.notifier import get_notifier
from app.config import get_settings
from app.deps import ApiError, require_coordinator, store_dep
from app.engine.nightwatch import run_nightwatch
from app.engine.wvi import live_snapshot
from app.models import PresignBody, utcnow
from app.seed.loader import load_seed, reset_demo
from app.store import Store

router = APIRouter(prefix="/api")
IST = ZoneInfo("Asia/Kolkata")


@router.get("/health")
def health(store: Store = Depends(store_dep)):
    s = get_settings()
    snap = store.get("WVI", "live") or store.get("WVI", "latest")
    return {
        "status": "ok", "store": store.kind, "gemini_configured": gemini.configured(),
        "weather_source": snap["weather_source"] if snap else "not_fetched",
        "notifier": get_notifier(store).kind, "storage": "s3" if s.bucket_name else "local",
        "demo_mode": s.demo_mode, "coordinator_key_hint": "winter-demo" if s.demo_mode else None,
        "disclaimer": load_seed()["disclaimer"], "time": utcnow().isoformat(),
    }


@router.get("/catalog")
def catalog():
    return {"items": [{"id": k, **v} for k, v in ITEMS.items()],
            "vehicles": [{"id": k, **v} for k, v in VEHICLES.items()]}


@router.get("/zones")
async def zones(refresh: bool = False, store: Store = Depends(store_dep)):
    snap = await live_snapshot(store, force_weather=refresh)
    rows = {r["zone_id"]: r for r in snap["zones"]}
    return {
        "generated_at": snap["generated_at"], "weather_source": snap["weather_source"],
        "zones": [{**z.model_dump(), **rows.get(z.id, {})} for z in repo.zones(store)],
    }


@router.get("/hubs")
def hubs(store: Store = Depends(store_dep)):
    return [{**h.model_dump(), "stock": repo.stock_totals(store, h.id)} for h in repo.hubs(store)]


@router.get("/impact")
def impact(store: Store = Depends(store_dep)):
    feed = repo.feed(store)
    items: dict[str, int] = defaultdict(int)
    people = 0
    for e in feed:
        people += e.get("people", 0)
        for it in e.get("items", []):
            items[it["item"]] += it["qty"]
    missions = repo.missions(store)
    done = [m for m in missions if m.status == "completed"]
    since = utcnow() - timedelta(hours=24)
    by_hour: dict[int, int] = defaultdict(int)
    for e in feed:
        t = datetime.fromisoformat(e["t"])
        if t >= since:
            by_hour[t.astimezone(IST).hour] += sum(i["qty"] for i in e.get("items", []))
    # critical-zone coverage: people in WVI>=75 zones whose request got stock assigned or delivered
    snap = store.get("WVI", "live") or store.get("WVI", "latest")
    crit = {r["zone_id"] for r in snap["zones"] if r["wvi"] >= 75} if snap else set()
    crit_needs = [n for n in repo.needs(store) if n.zone_id in crit and n.status != "cancelled" and not n.duplicate_of]
    total = sum(n.people_count for n in crit_needs)
    served = sum(n.people_count for n in crit_needs if n.status != "open")
    hours = [(datetime.now(IST) - timedelta(hours=h)).hour for h in range(11, -1, -1)]
    return {
        "people_reached": people,
        "items_delivered": dict(items),
        "items_total": sum(items.values()),
        "deliveries": len(feed),
        "missions_completed": len(done),
        "missions_active": len([m for m in missions if m.status in ("assigned", "accepted", "in_progress")]),
        "km_driven": round(sum(m.total_km for m in done), 1),
        "critical_zone_coverage": round(served / total, 3) if total else None,
        "by_hour": [{"hour": f"{h:02d}:00", "items": by_hour.get(h, 0)} for h in hours],
        "feed": [{k: e[k] for k in ("t", "text", "zone_name", "items") if k in e} for e in feed[:30]],
    }


@router.get("/nightwatch/latest")
def nightwatch_latest(store: Store = Depends(store_dep)):
    return {"snapshot": store.get("WVI", "latest"), "brief": store.get("BRIEF", "latest")}


@router.post("/nightwatch/run", dependencies=[Depends(require_coordinator)])
async def nightwatch_run(lang: str = "en", store: Store = Depends(store_dep)):
    summary = await run_nightwatch(store, notify=True, lang="hi" if lang == "hi" else "en")
    return {"summary": summary, "brief": store.get("BRIEF", "latest")}


@router.post("/uploads/presign")
def presign(body: PresignBody):
    return {**storage.presign_put(body.content_type), "max_bytes": storage.MAX_BYTES}


@router.get("/uploads/url")
def upload_url(key: str):
    if not storage.valid_key(key):
        raise ApiError(400, "bad_key", "Invalid photo key")
    return {"url": storage.presign_get(key)}


def _local_path(key: str):
    s = get_settings()
    if s.bucket_name or not storage.valid_key(key):
        raise ApiError(404, "not_found", "No such upload")
    return s.uploads_dir / key


@router.put("/uploads/local/{key:path}")
async def upload_local(key: str, request: Request):
    path = _local_path(key)
    if request.headers.get("content-type") not in storage.EXT:
        raise ApiError(400, "bad_type", "Only JPEG, PNG or WebP images")
    data = await request.body()
    if len(data) > storage.MAX_BYTES:
        raise ApiError(413, "too_large", "Photo must be 5 MB or less")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return {"key": key, "bytes": len(data)}


@router.get("/uploads/local/{key:path}")
def get_local(key: str):
    path = _local_path(key)
    if not path.exists():
        raise ApiError(404, "not_found", "No such upload")
    return FileResponse(path)


@router.get("/outbox")
def outbox(store: Store = Depends(store_dep)):
    if get_settings().alerts_topic_arn:
        raise ApiError(404, "not_available", "Outbox is local-only; on AWS alerts go through SNS.")
    return store.query("OUTBOX", limit=50, reverse=True)


@router.post("/demo/reset", dependencies=[Depends(require_coordinator)])
def demo_reset(store: Store = Depends(store_dep)):
    return {"reset": True, **reset_demo(store)}
