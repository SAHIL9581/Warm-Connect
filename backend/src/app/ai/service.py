"""AI features with mandatory rule fallbacks. Every result carries source: gemini | rules."""

from __future__ import annotations

import json
import re
from collections import defaultdict

from app import repo
from app.ai import fallback, gemini
from app.ai.prompts import BRIEF_SYSTEM, EXTRACT_SYSTEM, EXTRACT_USER, MISSION_SYSTEM
from app.ai.schemas import ExtractedItem, MissionBrief, NeedExtraction, NightBrief
from app.catalog import ITEMS, URGENCIES
from app.engine.wvi import OPEN_STATUSES
from app.geo import match_zone
from app.models import Mission, utcnow
from app.store import Store

LANGS = {"hi", "en", "hinglish", "other"}
_CTRL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def clean_text(text: str) -> str:
    return _CTRL.sub(" ", text).strip()[:1000]


def _validate(x: NeedExtraction) -> NeedExtraction:
    """Gemini output is untrusted: clamp every field into the domain."""
    merged: dict[str, int] = defaultdict(int)
    for it in x.items:
        if it.item in ITEMS:
            merged[it.item] += it.qty
    x.items = [ExtractedItem(item=k, qty=max(1, min(v, 200))) for k, v in merged.items() if v > 0]
    x.people_count = max(0, min(x.people_count, 500))
    x.children_count = max(0, min(x.children_count, x.people_count or 500))
    x.elderly_count = max(0, min(x.elderly_count, x.people_count or 500))
    x.urgency = x.urgency if x.urgency in URGENCIES else "medium"
    x.language_detected = x.language_detected if x.language_detected in LANGS else "other"
    x.confidence = max(0.0, min(float(x.confidence), 1.0))
    x.location_text, x.landmark_guess = x.location_text[:200], x.landmark_guess[:120]
    x.notes_en, x.urgency_reason = x.notes_en[:300], x.urgency_reason[:300]
    x.safety_flags = [f[:40] for f in x.safety_flags][:6]
    x.missing_info = [f[:60] for f in x.missing_info][:6]
    if not x.is_relief_request:
        x.items = []
    return x


async def parse_need(store: Store, text: str, source: str) -> dict:
    text = clean_text(text)
    zones = repo.zones(store)
    zone_list = "\n".join(f"{z.id}: {z.name}, {z.city} — {', '.join(z.landmarks)}" for z in zones)
    prompt = EXTRACT_USER.format(zones=zone_list, text=text.replace('"""', '"'),
                                 source="voice (speech-to-text, may contain errors)" if source == "voice" else "typed")
    result = await gemini.generate(EXTRACT_SYSTEM, prompt, NeedExtraction, 0.2, store)
    src = "gemini"
    if result is None:
        result, src = fallback.parse_text(text, zones), "rules"
    result = _validate(result)
    zone = match_zone(f"{result.landmark_guess} {result.location_text}", zones) or match_zone(text, zones)
    return {
        "extraction": result.model_dump(),
        "suggested_zone": {"id": zone.id, "name": zone.name} if zone else None,
        "suggested_lat": zone.lat if zone else None,
        "suggested_lon": zone.lon if zone else None,
        "source": src,
    }


def brief_context(store: Store, snapshot: dict) -> dict:
    zones = {z.id: z for z in repo.zones(store)}
    needs = repo.needs(store, OPEN_STATUSES)
    open_items: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    demand: dict[str, int] = defaultdict(int)
    for n in needs:
        if n.duplicate_of:
            continue
        for item, q in n.remaining().items():
            open_items[n.zone_id][item] += q
            demand[item] += q
    stock: dict[str, int] = defaultdict(int)
    for h in repo.hubs(store):
        for item, q in repo.stock_totals(store, h.id).items():
            stock[item] += q
    busy = {m.volunteer_id for m in repo.missions(store) if m.status in ("assigned", "accepted", "in_progress")}
    vols: dict[str, int] = defaultdict(int)
    for v in repo.volunteers(store):
        if v.active and v.id not in busy:
            vols[v.vehicle] += 1
    rows = sorted(snapshot["zones"], key=lambda r: -r["wvi"])
    return {
        "zones": [{"id": r["zone_id"], "name": ", ".join(filter(None, [zones[r["zone_id"]].name, zones[r["zone_id"]].city])), "wvi": r["wvi"], "level": r["level"],
                   "feels": r["tonight_min_feels_c"], "surge": r["surge"], "open_people": r["open_people"],
                   "open_items": dict(open_items[r["zone_id"]])} for r in rows if r["zone_id"] in zones],
        "demand": dict(demand), "stock": dict(stock), "volunteers": dict(vols),
        "open_needs": len([n for n in needs if not n.duplicate_of]),
        "open_people": sum(n.people_count for n in needs if not n.duplicate_of),
        "hubs": [{"name": h.name, "lat": h.lat, "lon": h.lon} for h in repo.hubs(store)],
    }


async def night_brief(store: Store, snapshot: dict, lang: str = "en") -> dict:
    ctx = brief_context(store, snapshot)
    now = utcnow()
    prompt = json.dumps({
        "date": now.date().isoformat(), "tonight_window": "18:00-08:00 IST", "language": lang,
        "zones_by_wvi": ctx["zones"][:10], "hub_stock_totals": ctx["stock"], "open_demand_totals": ctx["demand"],
        "available_volunteers_by_vehicle": ctx["volunteers"], "hubs": ctx["hubs"],
    }, ensure_ascii=False)
    result = await gemini.generate(BRIEF_SYSTEM, prompt, NightBrief, 0.5, store)
    src = "gemini"
    if result is None or not result.priority_zones:
        result, src = fallback.night_brief(ctx, lang), "rules"
    return {**result.model_dump(), "source": src, "generated_at": now.isoformat()}


async def mission_brief(store: Store, m: Mission, lang: str) -> dict:
    # only first name and counts go to Gemini, never emails
    data = {
        "volunteer_first_name": m.volunteer_name.split()[0], "vehicle": m.vehicle, "language": lang,
        "pickup_hub": m.hub_name, "total_km": m.total_km, "est_minutes": m.est_minutes,
        "load": [{"item": a.item, "qty": a.qty} for a in m.load],
        "stops": [{"seq": s.seq, "place": s.label, "people": s.people_count,
                   "items": [{"item": a.item, "qty": a.qty} for a in s.items]} for s in m.stops],
    }
    result = await gemini.generate(MISSION_SYSTEM, json.dumps(data, ensure_ascii=False), MissionBrief, 0.5, store)
    src = "gemini"
    if result is None:
        result, src = fallback.mission_brief(m, lang), "rules"
    return {**result.model_dump(), "source": src}
