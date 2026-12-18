"""Stock -> needs -> volunteer missions (plan §9.5). Deterministic and explainable.

Stock is consumed "donor-first FIFO": donated lots oldest-first, then the hub's opening
inventory. Plain FIFO would burn the opening stock first and donors would never see their
own items move; this ordering keeps the Trust Ledger meaningful.
"""

from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime

from app import repo
from app.catalog import ITEMS, VEHICLES, label, volume
from app.engine.routing import route
from app.geo import MAX_HUB_KM, MAX_VOLUNTEER_KM, haversine_km
from app.models import (
    AllocItem,
    Hub,
    LedgerEvent,
    LotRef,
    Mission,
    Need,
    StockLot,
    Stop,
    Volunteer,
    new_id,
    utcnow,
)
from app.store import ConflictError, Store

MAX_STOPS = 8
ACTIVE_MISSION = {"assigned", "accepted", "in_progress"}


@dataclass
class Demand:
    need: Need
    hub_id: str
    items: list[AllocItem] = field(default_factory=list)

    @property
    def volume(self) -> float:
        return volume(self.items)


def fifo_order(lots: list[StockLot]) -> list[StockLot]:
    return sorted(lots, key=lambda lot: (lot.pledge_id == "OPENING", lot.received_at, lot.id))


def take(lots: list[StockLot], item: str, qty: int) -> list[LotRef]:
    """Consume up to qty of item from FIFO-ordered lots (mutates qty_remaining)."""
    refs = []
    for lot in lots:
        if qty <= 0:
            break
        if lot.item != item or lot.qty_remaining <= 0:
            continue
        k = min(qty, lot.qty_remaining)
        lot.qty_remaining -= k
        qty -= k
        refs.append(LotRef(lot_id=lot.id, pledge_id=lot.pledge_id, qty=k))
    return refs


def split_lots(refs: list[LotRef], k: int) -> tuple[list[LotRef], list[LotRef]]:
    """First k units (FIFO) and the rest."""
    head, tail = [], []
    for r in refs:
        if k >= r.qty:
            head.append(r)
            k -= r.qty
        elif k > 0:
            head.append(LotRef(lot_id=r.lot_id, pledge_id=r.pledge_id, qty=k))
            tail.append(LotRef(lot_id=r.lot_id, pledge_id=r.pledge_id, qty=r.qty - k))
            k = 0
        else:
            tail.append(r)
    return head, tail


def split_items(items: list[AllocItem], cap: float) -> tuple[list[AllocItem], list[AllocItem]]:
    """Fill a chunk up to cap volume, item by item; return (chunk, rest)."""
    chunk, rest, left = [], [], cap
    for ai in items:
        k = min(ai.qty, math.floor(left / ITEMS[ai.item]["volume"] + 1e-9))
        if k > 0:
            h, t = split_lots(ai.lots, k)
            chunk.append(AllocItem(item=ai.item, qty=k, lots=h))
            left -= k * ITEMS[ai.item]["volume"]
            if ai.qty > k:
                rest.append(AllocItem(item=ai.item, qty=ai.qty - k, lots=t))
        else:
            rest.append(ai)
    return chunk, rest


def in_flight(missions: list[Mission]) -> dict[str, dict[str, int]]:
    """Per need, per item: quantities on pending stops of active missions."""
    out: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for m in missions:
        if m.status not in ACTIVE_MISSION:
            continue
        for s in m.stops:
            if s.status == "pending":
                for ai in s.items:
                    out[s.need_id][ai.item] += ai.qty
    return out


def _dist(a, b) -> float:
    return haversine_km(a.lat, a.lon, b.lat, b.lon)


def _merge_load(stops: list[Stop]) -> list[AllocItem]:
    agg: dict[str, AllocItem] = {}
    for s in stops:
        for ai in s.items:
            cur = agg.setdefault(ai.item, AllocItem(item=ai.item, qty=0, lots=[]))
            cur.qty += ai.qty
            cur.lots += [r.model_copy() for r in ai.lots]
    return list(agg.values())


def allocate(needs: list[Need], hubs: list[Hub], lots_by_hub: dict[str, list[StockLot]],
             volunteers: list[Volunteer], busy: set[str], flight: dict[str, dict[str, int]],
             zone_wvi: dict[str, int], zone_names: dict[str, str], now: datetime | None = None) -> dict:
    now = now or utcnow()
    work = {h: fifo_order([lot.model_copy() for lot in ls]) for h, ls in lots_by_hub.items()}
    hub_by_id = {h.id: h for h in hubs}
    unmet: list[dict] = []
    demands: dict[tuple[str, str], Demand] = {}

    # 1-2. priority order, source each item from the nearest hub that has stock
    ordered = sorted(needs, key=lambda n: (-n.priority, n.created_at))
    for n in ordered:
        near = sorted((h for h in hubs if _dist(n, h) <= MAX_HUB_KM), key=lambda h: _dist(n, h))
        for item, rem in n.remaining().items():
            rem -= flight.get(n.id, {}).get(item, 0)
            for h in near:
                if rem <= 0:
                    break
                refs = take(work.get(h.id, []), item, rem)
                got = sum(r.qty for r in refs)
                if got:
                    d = demands.setdefault((n.id, h.id), Demand(n, h.id))
                    d.items.append(AllocItem(item=item, qty=got, lots=refs))
                    rem -= got
            if rem > 0:
                unmet.append({"need_id": n.id, "zone_name": zone_names.get(n.zone_id, n.zone_id),
                              "item": item, "qty": rem, "reason": "no_stock" if near else "no_hub_nearby"})

    # 3. group by hub; hubs with the most urgent work pick volunteers first
    by_hub: dict[str, list[Demand]] = defaultdict(list)
    for d in demands.values():
        by_hub[d.hub_id].append(d)
    hub_order = sorted(by_hub, key=lambda h: -sum(d.need.priority for d in by_hub[h]))
    avail = [v for v in volunteers if v.active and v.id not in busy and v.vehicle in VEHICLES]
    missions: list[Mission] = []

    for hid in hub_order:
        hub = hub_by_id[hid]
        cands = sorted((v for v in avail if _dist(v, hub) <= MAX_VOLUNTEER_KM), key=lambda v: _dist(v, hub))
        queue: list[Demand] = []
        max_cap = max((VEHICLES[v.vehicle]["capacity"] for v in cands), default=0)
        for d in by_hub[hid]:
            while max_cap and d.volume > max_cap:  # bigger than any vehicle: split by item
                chunk, rest = split_items(d.items, max_cap)
                if not chunk:
                    break
                queue.append(Demand(d.need, hid, chunk))
                d.items = rest
            if d.items:
                queue.append(d)

        for v in cands:
            if not queue:
                break
            cap = VEHICLES[v.vehicle]["capacity"]
            chosen, used, pos = [], 0.0, hub
            while len(chosen) < MAX_STOPS:
                fits = [d for d in queue if used + d.volume <= cap]
                if not fits:
                    break
                # first stop: most urgent that fits; then nearest to keep the run short
                d = (max(fits, key=lambda x: x.need.priority) if not chosen
                     else min(fits, key=lambda x: _dist(pos, x.need)))
                chosen.append(d)
                queue.remove(d)
                used += d.volume
                pos = d.need
            if not chosen:
                continue
            avail.remove(v)
            missions.append(_build_mission(v, hub, chosen, used, zone_names, now))

        for d in queue:  # nobody left to carry it: give the stock back
            for ai in d.items:
                for r in ai.lots:
                    next(lot for lot in work[hid] if lot.id == r.lot_id).qty_remaining += r.qty
                unmet.append({"need_id": d.need.id, "zone_name": zone_names.get(d.need.zone_id, d.need.zone_id),
                              "item": ai.item, "qty": ai.qty, "reason": "no_volunteer"})

    return {"missions": missions, "unmet": unmet,
            "summary": _summary(missions, unmet, needs, zone_wvi, hubs)}


def _build_mission(v: Volunteer, hub: Hub, chosen: list[Demand], used: float, zone_names, now) -> Mission:
    order, km = route((hub.lat, hub.lon), [(d.need.lat, d.need.lon) for d in chosen])
    stops = []
    for seq, i in enumerate(order, start=1):
        n = chosen[i].need
        place = zone_names.get(n.zone_id, n.zone_id)
        stops.append(Stop(id=new_id("S"), seq=seq, need_id=n.id, lat=n.lat, lon=n.lon, zone_id=n.zone_id,
                          label=f"{place} — {n.location_text}" if n.location_text else place,
                          people_count=n.people_count, items=chosen[i].items))
    spec = VEHICLES[v.vehicle]
    return Mission(
        id=new_id("M"), created_at=now, volunteer_id=v.id, volunteer_name=v.name, vehicle=v.vehicle,
        hub_id=hub.id, hub_name=hub.name, hub_lat=hub.lat, hub_lon=hub.lon, status="proposed",
        load=_merge_load(stops), stops=stops, total_km=km,
        est_minutes=round(km / spec["speed_kmh"] * 60 + 6 * len(stops)),
        volume_used=round(used, 1), capacity=spec["capacity"],
    )


def _summary(missions: list[Mission], unmet: list[dict], needs: list[Need], zone_wvi, hubs) -> dict:
    covered = {s.need_id for m in missions for s in m.stops}
    people = {n.id: n.people_count for n in needs}
    items: dict[str, int] = defaultdict(int)
    for m in missions:
        for ai in m.load:
            items[ai.item] += ai.qty
    reasons: dict[str, int] = defaultdict(int)
    for u in unmet:
        reasons[u["reason"]] += 1
    crit = [n for n in needs if zone_wvi.get(n.zone_id, 0) >= 75]
    crit_people = sum(n.people_count for n in crit)
    crit_cov = sum(n.people_count for n in crit if n.id in covered)
    return {
        "needs_considered": len(needs),
        "needs_covered": len(covered),
        "people_covered": sum(people[i] for i in covered if i in people),
        "items_allocated": dict(items),
        "missions": len(missions),
        "total_km": round(sum(m.total_km for m in missions), 1),
        "unmet_count": len(unmet),
        "unmet_reasons": dict(reasons),
        "critical_zone_coverage": round(crit_cov / crit_people, 3) if crit_people else None,
    }


# ---------- orchestration ----------

def _inputs(store: Store):
    from app.engine.priority import refresh_priorities
    from app.engine.wvi import wvi_by_zone

    refresh_priorities(store)
    all_missions = repo.missions(store)
    needs = [n for n in repo.needs(store, {"open", "assigned", "partially_fulfilled"}) if n.duplicate_of is None]
    return {
        "needs": needs,
        "hubs": repo.hubs(store),
        "lots_by_hub": repo.all_lots(store),
        "volunteers": repo.volunteers(store),
        "busy": {m.volunteer_id for m in all_missions if m.status in ACTIVE_MISSION},
        "flight": in_flight(all_missions),
        "zone_wvi": wvi_by_zone(store),
        "zone_names": {z.id: z.name for z in repo.zones(store)},
    }


def run_allocation(store: Store, dry_run: bool = True, notifier=None) -> dict:
    inp = _inputs(store)
    result = allocate(**inp)
    flagged = len([n for n in repo.needs(store, {"open"}) if n.duplicate_of])
    result["summary"]["duplicates_awaiting_review"] = flagged
    if dry_run or not result["missions"]:
        result["committed"] = False
        return _serialize(result)

    now = utcnow()
    lots_by_id = {lot.id: lot for ls in inp["lots_by_hub"].values() for lot in ls}
    touched: dict[str, StockLot] = {}
    writes: list[tuple[str, str, dict]] = []
    hub_names = {h.id: h.name for h in inp["hubs"]}
    need_by_id = {n.id: n for n in inp["needs"]}
    for m in result["missions"]:
        m.status = "assigned"
        for ai in m.load:
            for r in ai.lots:
                lot = touched.setdefault(r.lot_id, lots_by_id[r.lot_id])
                lot.qty_remaining -= r.qty
                if lot.qty_remaining < 0:
                    raise ConflictError("stock changed during allocation")
        per_pledge: dict[tuple[str, str, str], int] = defaultdict(int)
        for s in m.stops:
            for ai in s.items:
                for r in ai.lots:
                    if r.pledge_id != "OPENING":
                        per_pledge[(r.pledge_id, ai.item, s.zone_id)] += r.qty
        for (pid, item, zid), qty in per_pledge.items():
            writes.append(repo.ledger_item(LedgerEvent(
                id=new_id("E"), pledge_id=pid, t=now, kind="allocated", item=item, qty=qty,
                zone_name=inp["zone_names"].get(zid), hub_name=hub_names[m.hub_id], mission_id=m.id)))
        writes.append(repo.mission_item(m))
        for s in m.stops:
            n = need_by_id[s.need_id]
            if n.status == "open":
                n.status = "assigned"
    writes += [repo.lot_item(lot) for lot in touched.values()]
    writes += [("NEED", n.id, n.model_dump(mode="json")) for n in need_by_id.values()
               if any(s.need_id == n.id for m in result["missions"] for s in m.stops)]
    store.transact_put(writes)

    if notifier:
        for m in result["missions"]:
            notifier.publish(
                f"volunteer:{m.volunteer_id}",
                f"WarmConnect mission: {len(m.stops)} stop{"" if len(m.stops) == 1 else "s"} from {m.hub_name}",
                mission_text(m),
            )
    result["committed"] = True
    return _serialize(result)


def mission_text(m: Mission) -> str:
    lines = [f"Hi {m.volunteer_name.split()[0]}, tonight's mission is ready.",
             f"Pick up at {m.hub_name}: " + ", ".join(label(a.item, a.qty) for a in m.load) + ".",
             f"{len(m.stops)} stop{"" if len(m.stops) == 1 else "s"} · {m.total_km} km · about {m.est_minutes} min.", ""]
    for s in m.stops:
        lines.append(f"{s.seq}. {s.label} — " + ", ".join(label(a.item, a.qty) for a in s.items))
    lines += ["", "Go in pairs, ask consent before giving, never photograph faces. Unresponsive person: call 112."]
    return "\n".join(lines)


def _serialize(result: dict) -> dict:
    return {**result, "missions": [m.model_dump(mode="json") for m in result["missions"]]}
