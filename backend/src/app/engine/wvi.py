"""Winter Vulnerability Index (plan §9.2). Pure functions + snapshot orchestration."""

from __future__ import annotations

from app import repo
from app.models import Zone, utcnow
from app.store import Store

WEIGHTS = {"cold": 0.35, "exposure": 0.25, "gap": 0.15, "pressure": 0.15, "frailty": 0.10}
OPEN_STATUSES = {"open", "assigned", "partially_fulfilled"}


def clamp(x: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, x))


def level(score: float) -> str:
    if score >= 75:
        return "critical"
    if score >= 55:
        return "high"
    if score >= 30:
        return "elevated"
    return "watch"


def wvi(zone: Zone, tonight_min_feels_c: float, open_need_people: int) -> dict:
    c = {
        "cold": clamp((12.0 - tonight_min_feels_c) / 12.0),
        "exposure": clamp(zone.unsheltered_est / 800.0),
        "gap": 1.0 - clamp(zone.shelter_capacity / max(zone.unsheltered_est, 1)),
        "pressure": clamp(open_need_people / 60.0),
        "frailty": clamp(zone.elderly_child_share / 0.45),
    }
    score = 100 * sum(WEIGHTS[k] * v for k, v in c.items())
    cover = clamp(zone.shelter_capacity / max(zone.unsheltered_est, 1))
    drivers = [f"Feels like {tonight_min_feels_c:.0f} °C tonight"]
    if c["gap"] > 0.3:
        drivers.append(f"Shelter beds cover only {cover * 100:.0f}% of estimated people outside")
    if open_need_people:
        drivers.append(f"{open_need_people} people in open requests")
    if c["frailty"] >= 0.7:
        drivers.append(f"High share of elderly and children ({zone.elderly_child_share * 100:.0f}%)")
    if c["exposure"] >= 0.75:
        drivers.append(f"About {zone.unsheltered_est} people estimated sleeping outside")
    return {
        "wvi": round(score),
        "level": level(score),
        "components": {k: round(v * 100) for k, v in c.items()},
        "drivers": drivers,
    }


def open_people_by_zone(store: Store) -> dict[str, int]:
    out: dict[str, int] = {}
    for n in repo.needs(store, OPEN_STATUSES):
        if n.duplicate_of is None:
            out[n.zone_id] = out.get(n.zone_id, 0) + n.people_count
    return out


def build_snapshot(zones: list[Zone], weather: dict[str, dict], open_people: dict[str, int],
                   previous: dict | None, weather_source: str) -> dict:
    prev = {z["zone_id"]: z["wvi"] for z in previous["zones"]} if previous else {}
    rows = []
    for z in zones:
        wx = weather[z.id]
        r = wvi(z, wx["tonight_min_feels_c"], open_people.get(z.id, 0))
        rose = r["wvi"] - prev[z.id] if z.id in prev else 0
        rows.append({
            "zone_id": z.id, **r, **wx,
            "open_people": open_people.get(z.id, 0),
            "delta": rose,
            "surge": wx["tonight_min_feels_c"] <= 5 or rose >= 10,
        })
    return {"generated_at": utcnow().isoformat(), "weather_source": weather_source, "zones": rows}


async def live_snapshot(store: Store, force_weather: bool = False) -> dict:
    """Current WVI with tonight's forecast; compared with the last Night Watch snapshot for surges."""
    from app.clients.openmeteo import fetch_tonight

    zones = repo.zones(store)
    weather, source = await fetch_tonight(store, zones, force=force_weather)
    snap = build_snapshot(zones, weather, open_people_by_zone(store), store.get("WVI", "latest"), source)
    store.put("WVI", "live", snap)
    return snap


def wvi_by_zone(store: Store) -> dict[str, int]:
    """Latest known WVI per zone without network (used by priority + allocation)."""
    snap = store.get("WVI", "live") or store.get("WVI", "latest")
    if snap:
        return {z["zone_id"]: z["wvi"] for z in snap["zones"]}
    from app.clients.openmeteo import DEFAULT_FEELS_C

    people = open_people_by_zone(store)
    return {z.id: wvi(z, DEFAULT_FEELS_C, people.get(z.id, 0))["wvi"] for z in repo.zones(store)}
