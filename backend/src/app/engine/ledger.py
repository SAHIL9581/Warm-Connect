"""Pledge receipt, deliveries, returns and the donor Trust Ledger (plan §9.6)."""

from __future__ import annotations

from collections import defaultdict
from zoneinfo import ZoneInfo

from app import repo
from app.catalog import label
from app.engine.allocation import split_lots
from app.models import DeliverBody, LedgerEvent, Mission, Pledge, new_id, utcnow
from app.store import Store

IST = ZoneInfo("Asia/Kolkata")


class LedgerError(Exception):
    def __init__(self, code: str, message: str, status: int = 409):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


def receive_pledge(store: Store, pledge_id: str) -> Pledge:
    p = repo.pledge(store, pledge_id)
    if not p:
        raise LedgerError("not_found", "Pledge not found", 404)
    if p.status != "pledged":
        raise LedgerError("already_received", "Pledge was already received")
    hub = repo.hub(store, p.hub_id)
    now = utcnow()
    writes = []
    for it in p.items:
        writes.append(repo.lot_item(repo.new_lot(p.hub_id, it.item, it.qty, p.id, now)))
        writes.append(repo.ledger_item(LedgerEvent(id=new_id("E"), pledge_id=p.id, t=now, kind="received",
                                                   item=it.item, qty=it.qty, hub_name=hub.name if hub else None)))
    p.status = "received"
    writes.append(("PLEDGE", p.id, p.model_dump(mode="json")))
    store.transact_put(writes)
    return p


def _pledge_events_for(ai, k: int):
    """Split an allocated item's lots: (delivered refs, undelivered refs) for k delivered units."""
    return split_lots(ai.lots, k)


def deliver(store: Store, mission_id: str, stop_id: str, body: DeliverBody) -> Mission:
    m = repo.mission(store, mission_id)
    if not m:
        raise LedgerError("not_found", "Mission not found", 404)
    if m.status not in ("assigned", "accepted", "in_progress"):
        raise LedgerError("bad_status", f"Mission is {m.status}")
    stop = next((s for s in m.stops if s.id == stop_id), None)
    if not stop:
        raise LedgerError("not_found", "Stop not found", 404)
    if stop.status != "pending":
        raise LedgerError("already_done", f"Stop already {stop.status}")

    now = utcnow()
    stop.note = body.note
    m.status = "in_progress"
    if body.skipped:
        stop.status = "skipped"
        repo.save_mission(store, m, check=True)
        return m

    allocated = {ai.item: ai for ai in stop.items}
    for d in body.delivered:
        if d.item not in allocated:
            raise LedgerError("bad_item", f"{d.item} was not allocated to this stop", 400)
        if d.qty > allocated[d.item].qty:
            raise LedgerError("over_delivery", f"Delivered {d.qty} {d.item} but only {allocated[d.item].qty} allocated", 400)
    got = {d.item: d.qty for d in body.delivered}
    for ai in stop.items:
        ai.delivered = got.get(ai.item, 0)
    stop.status, stop.delivered_at, stop.photo_key = "delivered", now, body.photo_key

    zone = store.get("ZONE", stop.zone_id) or {"name": stop.zone_id}
    writes = []
    per_pledge: dict[tuple[str, str], int] = defaultdict(int)
    for ai in stop.items:
        done, _ = _pledge_events_for(ai, ai.delivered)
        for r in done:
            if r.pledge_id != "OPENING":
                per_pledge[(r.pledge_id, ai.item)] += r.qty
    for (pid, item), qty in per_pledge.items():
        writes.append(repo.ledger_item(LedgerEvent(id=new_id("E"), pledge_id=pid, t=now, kind="delivered",
                                                   item=item, qty=qty, zone_name=zone["name"],
                                                   hub_name=m.hub_name, mission_id=m.id)))

    need = repo.need(store, stop.need_id)
    if need:
        for ni in need.items:
            ni.qty_fulfilled = min(ni.qty, ni.qty_fulfilled + got.get(ni.item, 0))
        need.status = "fulfilled" if all(i.qty_fulfilled >= i.qty for i in need.items) else "partially_fulfilled"
        writes.append(("NEED", need.id, {**need.model_dump(mode="json"), "version": need.version + 1}))

    repo.save_mission(store, m, check=True)  # version check first: a conflict writes nothing else
    store.transact_put(writes)
    delivered_items = [{"item": ai.item, "qty": ai.delivered} for ai in stop.items if ai.delivered]
    if delivered_items:
        hhmm = now.astimezone(IST).strftime("%H:%M")
        text = " + ".join(label(i["item"], i["qty"]) for i in delivered_items)
        repo.add_feed(store, {"t": now.isoformat(), "kind": "delivered", "zone_id": stop.zone_id,
                              "zone_name": zone["name"], "items": delivered_items,
                              "people": stop.people_count, "mission_id": m.id,
                              "text": f"{text} delivered near {zone['name']} · {hhmm}"})
    for pid in {p for p, _ in per_pledge}:
        refresh_pledge_status(store, pid)
    return m


def complete(store: Store, mission_id: str) -> Mission:
    """Close a mission: undelivered items go back to the hub as new lots (same pledge)."""
    m = repo.mission(store, mission_id)
    if not m:
        raise LedgerError("not_found", "Mission not found", 404)
    if m.status == "completed":
        raise LedgerError("bad_status", "Mission already completed")
    now = utcnow()
    writes = []
    returned_pledges = set()
    for s in m.stops:
        if s.status == "pending":
            s.status, s.note = "skipped", s.note or "Not visited"
        unmet = False
        for ai in s.items:
            _, back = _pledge_events_for(ai, ai.delivered)
            for r in back:
                unmet = True
                writes.append(repo.lot_item(repo.new_lot(m.hub_id, ai.item, r.qty, r.pledge_id, now)))
                if r.pledge_id != "OPENING":
                    returned_pledges.add(r.pledge_id)
                    writes.append(repo.ledger_item(LedgerEvent(
                        id=new_id("E"), pledge_id=r.pledge_id, t=now, kind="returned", item=ai.item,
                        qty=r.qty, hub_name=m.hub_name, mission_id=m.id)))
        need = repo.need(store, s.need_id)
        if unmet and need and need.status not in ("fulfilled", "cancelled"):
            need.status = "partially_fulfilled" if any(i.qty_fulfilled for i in need.items) else "open"
            writes.append(("NEED", need.id, {**need.model_dump(mode="json"), "version": need.version + 1}))
    m.status = "completed"
    repo.save_mission(store, m, check=True)
    store.transact_put(writes)
    for pid in returned_pledges:
        refresh_pledge_status(store, pid)
    return m


def totals(events: list[LedgerEvent], pledge: Pledge) -> dict:
    by: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for e in events:
        by[e.item][e.kind] += e.qty
    rows = {}
    for it in pledge.items:
        k = by[it.item]
        received = k["received"]
        in_transit = k["allocated"] - k["delivered"] - k["returned"]
        rows[it.item] = {
            "pledged": it.qty, "received": received, "delivered": k["delivered"], "in_transit": in_transit,
            "at_hub": received - k["allocated"] + k["returned"], "awaiting_dropoff": it.qty - received,
        }
    overall = {key: sum(r[key] for r in rows.values()) for key in
               ("pledged", "received", "delivered", "in_transit", "at_hub", "awaiting_dropoff")}
    return {"by_item": rows, **overall}


def refresh_pledge_status(store: Store, pledge_id: str) -> None:
    p = repo.pledge(store, pledge_id)
    if not p or p.status == "pledged":
        return
    t = totals(repo.ledger(store, pledge_id), p)
    p.status = ("distributed" if t["delivered"] >= t["pledged"] else
                "partially_distributed" if t["delivered"] else "received")
    repo.save_pledge(store, p)


def pledge_view(store: Store, pledge_id: str) -> dict | None:
    p = repo.pledge(store, pledge_id)
    if not p:
        return None
    events = repo.ledger(store, pledge_id)
    hub = repo.hub(store, p.hub_id)
    return {
        "pledge": p.model_dump(mode="json", exclude={"donor_email"}),
        "hub": hub.model_dump() if hub else None,
        "events": [e.model_dump(mode="json") for e in events],
        "totals": totals(events, p),
        "zones_reached": sorted({e.zone_name for e in events if e.kind == "delivered" and e.zone_name}),
    }
