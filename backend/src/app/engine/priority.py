"""Need priority score (plan §9.3)."""

from __future__ import annotations

from datetime import datetime

from app import repo
from app.models import Need, utcnow
from app.store import Store

URGENCY_W = {"critical": 1.0, "high": 0.75, "medium": 0.5, "low": 0.25}


def priority(need: Need, zone_wvi: float, now: datetime) -> float:
    base = URGENCY_W[need.urgency] * (0.5 + 0.5 * zone_wvi / 100)
    people = 1 + 0.4 * min(need.people_count, 20) / 20
    vulnerable = 0.15 if (need.children_count or need.elderly_count) else 0.0
    waiting_h = max((now - need.created_at).total_seconds(), 0) / 3600
    wait = 0.2 * min(waiting_h, 24) / 24
    return round(base * people + vulnerable + wait, 4)


def refresh_priorities(store: Store, now: datetime | None = None) -> int:
    from app.engine.wvi import wvi_by_zone

    now = now or utcnow()
    scores = wvi_by_zone(store)
    changed = 0
    for n in repo.needs(store, {"open", "assigned", "partially_fulfilled"}):
        p = priority(n, scores.get(n.zone_id, 50), now)
        if p != n.priority:
            n.priority = p
            repo.save_need(store, n)
            changed += 1
    return changed
