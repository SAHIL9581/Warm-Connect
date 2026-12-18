"""Tonight's cold per zone from Open-Meteo (no key). Cached 1 h; falls back to last cache, then 6 °C."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import httpx

from app.models import utcnow
from app.store import Store

log = logging.getLogger(__name__)
IST = ZoneInfo("Asia/Kolkata")
URL = "https://api.open-meteo.com/v1/forecast"
DEFAULT_FEELS_C = 6.0
CACHE_SECONDS = 3600


def tonight_window(now: datetime) -> tuple[datetime, datetime]:
    """18:00 local -> 08:00 next day. Before 08:00 it is still 'last night'."""
    local = now.astimezone(IST)
    start = local.replace(hour=18, minute=0, second=0, microsecond=0)
    if local.hour < 8:
        start -= timedelta(days=1)
    return start, start + timedelta(hours=14)


def summarize(loc: dict, now: datetime) -> dict:
    """One Open-Meteo location block -> tonight's min feels-like, min temp, max wind."""
    start, end = tonight_window(now)
    lo, hi = start.timestamp(), end.timestamp()
    h = loc["hourly"]
    idx = [i for i, t in enumerate(h["time"]) if lo <= t <= hi]
    if not idx:  # window outside the forecast range: use whatever is available
        idx = list(range(len(h["time"])))
    feels = [h["apparent_temperature"][i] for i in idx if h["apparent_temperature"][i] is not None]
    temps = [h["temperature_2m"][i] for i in idx if h["temperature_2m"][i] is not None]
    wind = [h["wind_speed_10m"][i] for i in idx if h["wind_speed_10m"][i] is not None]
    return {
        "tonight_min_feels_c": round(min(feels), 1) if feels else DEFAULT_FEELS_C,
        "tonight_min_temp_c": round(min(temps), 1) if temps else DEFAULT_FEELS_C,
        "max_wind_kmh": round(max(wind), 1) if wind else 0.0,
    }


async def fetch_tonight(store: Store, zones, force: bool = False) -> tuple[dict[str, dict], str]:
    """Returns ({zone_id: summary}, source) where source is live | cached | default."""
    cached = store.get("WX", "latest")
    now = utcnow()
    if cached and not force:
        age = (now - datetime.fromisoformat(cached["fetched_at"])).total_seconds()
        if age < CACHE_SECONDS and set(cached["zones"]) >= {z.id for z in zones}:
            return cached["zones"], "live"
    params = {
        "latitude": ",".join(f"{z.lat:.4f}" for z in zones),
        "longitude": ",".join(f"{z.lon:.4f}" for z in zones),
        "hourly": "apparent_temperature,temperature_2m,wind_speed_10m,relative_humidity_2m",
        "forecast_days": 2,
        "timezone": "Asia/Kolkata",
        "timeformat": "unixtime",
    }
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.get(URL, params=params)
            resp.raise_for_status()
            data = resp.json()
        locs = data if isinstance(data, list) else [data]  # one point -> object, many -> array
        result = {z.id: summarize(loc, now) for z, loc in zip(zones, locs, strict=True)}
        store.put("WX", "latest", {"fetched_at": now.isoformat(), "zones": result})
        return result, "live"
    except Exception as e:  # network, HTTP, shape errors: fall back, never crash
        log.warning("open-meteo failed: %s", e)
        default = {"tonight_min_feels_c": DEFAULT_FEELS_C, "tonight_min_temp_c": DEFAULT_FEELS_C, "max_wind_kmh": 0.0}
        known = cached["zones"] if cached else {}
        if known:  # a zone added since the last fetch gets the default; the rest keep cached values
            return {z.id: known.get(z.id, default) for z in zones}, "cached"
        return {z.id: default for z in zones}, "default"
