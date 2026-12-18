"""Possible-duplicate detection for new needs (plan §9.4)."""

from __future__ import annotations

from datetime import datetime, timedelta

from app.geo import haversine_km
from app.models import Need

MAX_DIST_KM = 0.3
WINDOW = timedelta(hours=12)


def jaccard(a: set[str], b: set[str]) -> float:
    return len(a & b) / len(a | b) if a | b else 0.0


def candidates(lat: float, lon: float, items: set[str], people: int, open_needs: list[Need],
               now: datetime) -> list[dict]:
    out = []
    for n in open_needs:
        if n.status not in ("open", "assigned", "partially_fulfilled"):
            continue
        dist = haversine_km(lat, lon, n.lat, n.lon)
        if dist > MAX_DIST_KM or now - n.created_at > WINDOW:
            continue
        sim = jaccard(items, {i.item for i in n.items})
        if sim >= 0.5 or abs(n.people_count - people) <= 2:
            out.append({
                "id": n.id, "distance_m": round(dist * 1000), "hours_ago": round((now - n.created_at).total_seconds() / 3600, 1),
                "people_count": n.people_count, "items": [i.model_dump() for i in n.items],
                "location_text": n.location_text, "urgency": n.urgency, "item_similarity": round(sim, 2),
            })
    return sorted(out, key=lambda c: c["distance_m"])
