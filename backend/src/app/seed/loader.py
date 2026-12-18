import json
from datetime import timedelta
from pathlib import Path

from app import repo
from app.models import Hub, LedgerEvent, Need, NeedItem, Pledge, Volunteer, Zone, new_id, utcnow
from app.store import Store

SEED_PATH = Path(__file__).with_name("india_seed.json")


def load_seed() -> dict:
    return json.loads(SEED_PATH.read_text(encoding="utf-8"))


def ensure_seeded(store: Store) -> None:
    if store.get("META", "seeded") is None and not store.query("ZONE", limit=1):
        reset_demo(store)


def reset_demo(store: Store) -> dict:
    """Wipe every app item and load the India-wide demo seed. Idempotent."""
    from app.engine.priority import refresh_priorities

    seed = load_seed()
    store.clear()
    now = utcnow()
    items: list[tuple[str, str, dict]] = []

    for z in seed["zones"]:
        items.append(("ZONE", z["id"], Zone(**z).model_dump()))
    for h in seed["hubs"]:
        hub = Hub(**{k: v for k, v in h.items() if k != "stock"})
        items.append(("HUB", hub.id, hub.model_dump()))
        for item, qty in h["stock"].items():
            items.append(repo.lot_item(repo.new_lot(hub.id, item, qty, "OPENING", now - timedelta(days=5))))
    for v in seed["volunteers"]:
        items.append(("VOL", v["id"], Volunteer(**v).model_dump(mode="json")))
    for n in seed["needs"]:
        need = Need(
            **{k: v for k, v in n.items() if k not in ("hours_ago", "items")},
            created_at=now - timedelta(hours=n["hours_ago"]),
            items=[NeedItem(**i) for i in n["items"]],
            source="seed",
        )
        items.append(("NEED", need.id, need.model_dump(mode="json")))

    hub_names = {h["id"]: h["name"] for h in seed["hubs"]}
    for p in seed["pledges"]:
        t = now - timedelta(days=p["days_ago"], hours=2)
        pledge = Pledge(id=p["id"], created_at=t, donor_display_name=p["donor_display_name"],
                        donor_email=p["donor_email"], hub_id=p["hub_id"], items=p["items"],
                        status="received" if p["received"] else "pledged")
        items.append(("PLEDGE", pledge.id, pledge.model_dump(mode="json")))
        for it in pledge.items:
            items.append(repo.ledger_item(LedgerEvent(id=new_id("E"), pledge_id=pledge.id, t=t, kind="pledged",
                                                      item=it.item, qty=it.qty, hub_name=hub_names[pledge.hub_id])))
            if p["received"]:
                rt = t + timedelta(hours=5)
                items.append(repo.lot_item(repo.new_lot(pledge.hub_id, it.item, it.qty, pledge.id, rt)))
                items.append(repo.ledger_item(LedgerEvent(id=new_id("E"), pledge_id=pledge.id, t=rt,
                                                          kind="received", item=it.item, qty=it.qty,
                                                          hub_name=hub_names[pledge.hub_id])))

    items.append(("META", "seeded", {"at": now.isoformat(), "disclaimer": seed["disclaimer"]}))
    store.transact_put(items)
    refresh_priorities(store)
    return {"zones": len(seed["zones"]), "hubs": len(seed["hubs"]), "needs": len(seed["needs"]),
            "volunteers": len(seed["volunteers"]), "pledges": len(seed["pledges"])}
