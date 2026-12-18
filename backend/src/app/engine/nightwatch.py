"""Night Watch (plan §9.7): tonight's cold -> WVI -> priorities -> surges -> brief -> alerts."""

from __future__ import annotations

import logging

from app import repo
from app.ai.service import night_brief
from app.clients.notifier import get_notifier
from app.config import get_settings
from app.engine.priority import refresh_priorities
from app.engine.wvi import build_snapshot, open_people_by_zone
from app.models import utcnow
from app.store import Store

log = logging.getLogger(__name__)


async def run_nightwatch(store: Store, notify: bool = True, lang: str = "en") -> dict:
    from app.clients.openmeteo import fetch_tonight

    zones = repo.zones(store)
    weather, source = await fetch_tonight(store, zones, force=True)
    previous = store.get("WVI", "latest")
    snap = build_snapshot(zones, weather, open_people_by_zone(store), previous, source)
    if previous:
        store.put("WVI", "previous", previous)
    store.put("WVI", "latest", snap)
    store.put("WVI", "live", snap)
    reprioritized = refresh_priorities(store)

    names = {z.id: z.name for z in zones}
    surges = sorted((r for r in snap["zones"] if r["surge"]), key=lambda r: -r["wvi"])
    brief = await night_brief(store, snap, lang)
    store.put("BRIEF", "latest", brief)

    if notify:
        n = get_notifier(store)
        email = get_settings().coordinator_email
        if email and n.kind == "sns" and store.get("META", "coordinator_sub") is None:
            n.subscribe(email, ["coordinator"])  # AWS emails a confirmation link once
            store.put("META", "coordinator_sub", {"at": utcnow().isoformat()})
        body = [brief["headline"], "", brief["situation"], "", "Priority zones:"]
        body += [f"- {z['zone_name']}: {z['why']}" for z in brief["priority_zones"]]
        if brief["stock_warnings"]:
            body += ["", "Stock warnings:"] + [f"- {w}" for w in brief["stock_warnings"]]
        body += ["", f"Volunteer plan: {brief['volunteer_plan']}", "", "Safety:"]
        body += [f"- {s}" for s in brief["safety_reminders"]]
        n.publish("coordinator", f"WarmConnect night brief: {brief['headline']}", "\n".join(body))
        if surges:
            lines = [f"- {names[r['zone_id']]}: WVI {r['wvi']}, feels like {r['tonight_min_feels_c']:.0f} °C"
                     for r in surges[:3]]
            n.publish("volunteer", "WarmConnect: cold surge tonight",
                      "Cold-surge zones tonight:\n" + "\n".join(lines) +
                      "\n\nOpen the app to see if you have a mission. Go in pairs and stay warm.")

    summary = {"generated_at": snap["generated_at"], "weather_source": source, "zones": len(zones),
               "surge_zones": [names[r["zone_id"]] for r in surges], "reprioritized_needs": reprioritized,
               "brief_source": brief["source"], "headline": brief["headline"]}
    log.info("night watch: %s", summary)
    return summary
